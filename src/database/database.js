import pg from 'pg';
import { createClient } from 'redis';
import dotenv from 'dotenv';
import { logger } from '../utils/logger.js';

dotenv.config();

const { Pool } = pg;

class Database {
    constructor() {
        this.pool = null;
        this.redis = null;
        this.isConnected = false;
    }

    async connect() {
        try {
            // Initialize PostgreSQL connection
            this.pool = new Pool({
                connectionString: process.env.DATABASE_URL,
                host: process.env.DB_HOST,
                port: process.env.DB_PORT,
                database: process.env.DB_NAME,
                user: process.env.DB_USER,
                password: process.env.DB_PASSWORD,
                max: 20, // Maximum number of connections in pool
                idleTimeoutMillis: 30000,
                connectionTimeoutMillis: 2000,
                ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
            });

            // Test PostgreSQL connection
            const client = await this.pool.connect();
            await client.query('SELECT NOW()');
            client.release();

            // Initialize Redis connection
            this.redis = createClient({
                url: process.env.REDIS_URL,
                host: process.env.REDIS_HOST,
                port: process.env.REDIS_PORT,
                password: process.env.REDIS_PASSWORD,
                retry_strategy: (options) => {
                    if (options.error && options.error.code === 'ECONNREFUSED') {
                        logger.error('Redis connection refused');
                        return new Error('Redis connection refused');
                    }
                    if (options.total_retry_time > 1000 * 60 * 60) {
                        return new Error('Redis retry time exhausted');
                    }
                    if (options.attempt > 10) {
                        return undefined;
                    }
                    return Math.min(options.attempt * 100, 3000);
                }
            });

            this.redis.on('error', (err) => {
                logger.error('Redis error:', err);
            });

            this.redis.on('connect', () => {
                logger.info('Redis connected');
            });

            await this.redis.connect();
            
            this.isConnected = true;
            logger.info('Database connections established successfully');

        } catch (error) {
            logger.error('Database connection failed:', error);
            throw error;
        }
    }

    async disconnect() {
        try {
            if (this.pool) {
                await this.pool.end();
                logger.info('PostgreSQL pool closed');
            }
            
            if (this.redis) {
                await this.redis.quit();
                logger.info('Redis connection closed');
            }

            this.isConnected = false;
        } catch (error) {
            logger.error('Error disconnecting from database:', error);
            throw error;
        }
    }

    // PostgreSQL query methods
    async query(text, params = []) {
        const start = Date.now();
        try {
            const res = await this.pool.query(text, params);
            const duration = Date.now() - start;
            
            if (duration > 1000) {
                logger.warn(`Slow query (${duration}ms):`, { query: text.substring(0, 100), duration });
            }
            
            return res;
        } catch (error) {
            logger.error('Database query error:', { error: error.message, query: text.substring(0, 100) });
            throw error;
        }
    }

    async transaction(callback) {
        const client = await this.pool.connect();
        try {
            await client.query('BEGIN');
            const result = await callback(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }

    // Redis methods
    async get(key) {
        try {
            return await this.redis.get(key);
        } catch (error) {
            logger.error('Redis GET error:', error);
            return null;
        }
    }

    async set(key, value, expiry = null) {
        try {
            if (expiry) {
                return await this.redis.setEx(key, expiry, value);
            }
            return await this.redis.set(key, value);
        } catch (error) {
            logger.error('Redis SET error:', error);
            return false;
        }
    }

    async del(key) {
        try {
            return await this.redis.del(key);
        } catch (error) {
            logger.error('Redis DEL error:', error);
            return false;
        }
    }

    async exists(key) {
        try {
            return await this.redis.exists(key);
        } catch (error) {
            logger.error('Redis EXISTS error:', error);
            return false;
        }
    }

    async hget(hash, key) {
        try {
            return await this.redis.hGet(hash, key);
        } catch (error) {
            logger.error('Redis HGET error:', error);
            return null;
        }
    }

    async hset(hash, key, value) {
        try {
            return await this.redis.hSet(hash, key, value);
        } catch (error) {
            logger.error('Redis HSET error:', error);
            return false;
        }
    }

    async hdel(hash, key) {
        try {
            return await this.redis.hDel(hash, key);
        } catch (error) {
            logger.error('Redis HDEL error:', error);
            return false;
        }
    }

    async hgetall(hash) {
        try {
            return await this.redis.hGetAll(hash);
        } catch (error) {
            logger.error('Redis HGETALL error:', error);
            return {};
        }
    }

    // Cache methods with JSON serialization
    async cacheSet(key, data, expiry = 3600) {
        try {
            const serialized = JSON.stringify(data);
            return await this.set(key, serialized, expiry);
        } catch (error) {
            logger.error('Cache SET error:', error);
            return false;
        }
    }

    async cacheGet(key) {
        try {
            const data = await this.get(key);
            return data ? JSON.parse(data) : null;
        } catch (error) {
            logger.error('Cache GET error:', error);
            return null;
        }
    }

    // Health check method
    async healthCheck() {
        const health = {
            postgres: false,
            redis: false,
            timestamp: new Date().toISOString()
        };

        try {
            // Check PostgreSQL
            await this.query('SELECT 1');
            health.postgres = true;
        } catch (error) {
            logger.error('PostgreSQL health check failed:', error);
        }

        try {
            // Check Redis
            await this.redis.ping();
            health.redis = true;
        } catch (error) {
            logger.error('Redis health check failed:', error);
        }

        return health;
    }

    // Performance monitoring
    async recordMetric(name, value, tags = {}) {
        try {
            await this.query(
                'INSERT INTO performance_metrics (metric_name, metric_value, tags) VALUES ($1, $2, $3)',
                [name, value, JSON.stringify(tags)]
            );
        } catch (error) {
            logger.error('Error recording metric:', error);
        }
    }

    // Error logging
    async logError(errorType, errorMessage, stackTrace, context = {}, guildId = null, userId = null, channelId = null) {
        try {
            await this.query(
                `INSERT INTO error_logs (error_type, error_message, stack_trace, context, guild_id, user_id, channel_id) 
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [errorType, errorMessage, stackTrace, JSON.stringify(context), guildId, userId, channelId]
            );
        } catch (error) {
            logger.error('Error logging to database:', error);
        }
    }
}

// Create singleton instance
const database = new Database();

export default database;