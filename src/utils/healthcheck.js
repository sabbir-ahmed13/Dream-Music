import database from '../database/database.js';
import { logger } from './logger.js';

/**
 * Performs a comprehensive health check of all bot services
 * @returns {Promise<Object>} Health check results
 */
export async function performHealthCheck() {
    const healthStatus = {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        services: {
            database: { status: 'unknown', details: {} },
            redis: { status: 'unknown', details: {} },
            discord: { status: 'unknown', details: {} },
            memory: { status: 'unknown', details: {} }
        },
        uptime: process.uptime(),
        version: process.env.npm_package_version || '1.0.0'
    };

    let overallHealthy = true;

    try {
        // Check database connectivity
        const dbHealth = await database.healthCheck();
        healthStatus.services.database = {
            status: (dbHealth.postgres && dbHealth.redis) ? 'healthy' : 'unhealthy',
            details: {
                postgres: dbHealth.postgres ? 'connected' : 'disconnected',
                redis: dbHealth.redis ? 'connected' : 'disconnected',
                lastCheck: dbHealth.timestamp
            }
        };

        if (!dbHealth.postgres || !dbHealth.redis) {
            overallHealthy = false;
        }

    } catch (error) {
        healthStatus.services.database = {
            status: 'error',
            details: { error: error.message }
        };
        overallHealthy = false;
    }

    try {
        // Check memory usage
        const memoryUsage = process.memoryUsage();
        const memoryUsageMB = {
            rss: Math.round(memoryUsage.rss / 1024 / 1024),
            heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024),
            heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024),
            external: Math.round(memoryUsage.external / 1024 / 1024)
        };

        const memoryThreshold = 1024; // 1GB threshold
        const isMemoryHealthy = memoryUsageMB.rss < memoryThreshold;

        healthStatus.services.memory = {
            status: isMemoryHealthy ? 'healthy' : 'warning',
            details: {
                usage: memoryUsageMB,
                threshold: `${memoryThreshold}MB`,
                percentage: Math.round((memoryUsageMB.rss / memoryThreshold) * 100)
            }
        };

        if (!isMemoryHealthy) {
            logger.warn('Memory usage above threshold', memoryUsageMB);
        }

    } catch (error) {
        healthStatus.services.memory = {
            status: 'error',
            details: { error: error.message }
        };
        overallHealthy = false;
    }

    // Set overall status
    healthStatus.status = overallHealthy ? 'healthy' : 'unhealthy';

    return healthStatus;
}

/**
 * Quick health check for Docker health check
 * @returns {Promise<boolean>} Whether the service is healthy
 */
export async function quickHealthCheck() {
    try {
        // Basic connectivity checks
        const dbHealth = await database.healthCheck();
        const memoryUsage = process.memoryUsage();
        const memoryUsageMB = Math.round(memoryUsage.rss / 1024 / 1024);
        
        // Service is healthy if:
        // 1. Database is connected
        // 2. Redis is connected  
        // 3. Memory usage is under 2GB
        const isHealthy = dbHealth.postgres && dbHealth.redis && memoryUsageMB < 2048;
        
        if (!isHealthy) {
            logger.warn('Health check failed', {
                postgres: dbHealth.postgres,
                redis: dbHealth.redis,
                memoryMB: memoryUsageMB
            });
        }
        
        return isHealthy;

    } catch (error) {
        logger.error('Health check error:', error);
        return false;
    }
}

/**
 * Export health check endpoint for web server
 */
export function createHealthCheckEndpoint(app) {
    app.get('/health', async (req, res) => {
        try {
            const health = await performHealthCheck();
            const statusCode = health.status === 'healthy' ? 200 : 503;
            
            res.status(statusCode).json(health);
        } catch (error) {
            logger.error('Health check endpoint error:', error);
            res.status(500).json({
                status: 'error',
                timestamp: new Date().toISOString(),
                error: error.message
            });
        }
    });

    app.get('/health/quick', async (req, res) => {
        try {
            const isHealthy = await quickHealthCheck();
            res.status(isHealthy ? 200 : 503).json({
                status: isHealthy ? 'healthy' : 'unhealthy',
                timestamp: new Date().toISOString()
            });
        } catch (error) {
            logger.error('Quick health check endpoint error:', error);
            res.status(500).json({
                status: 'error',
                timestamp: new Date().toISOString()
            });
        }
    });
}

// For Docker health check script
if (process.argv[2] === '--docker-healthcheck') {
    quickHealthCheck()
        .then(isHealthy => {
            process.exit(isHealthy ? 0 : 1);
        })
        .catch(() => {
            process.exit(1);
        });
}