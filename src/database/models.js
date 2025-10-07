import database from './database.js';
import { logger } from '../utils/logger.js';

export class Guild {
    static async findById(id) {
        try {
            const result = await database.query('SELECT * FROM guilds WHERE id = $1', [id]);
            return result.rows[0] || null;
        } catch (error) {
            logger.error('Error finding guild by ID:', error);
            return null;
        }
    }

    static async create(guildData) {
        try {
            const { id, name, prefix = '!', defaultCategoryId = null } = guildData;
            const result = await database.query(
                'INSERT INTO guilds (id, name, prefix, default_category_id) VALUES ($1, $2, $3, $4) RETURNING *',
                [id, name, prefix, defaultCategoryId]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error creating guild:', error);
            return null;
        }
    }

    static async update(id, updates) {
        try {
            const fields = Object.keys(updates);
            const values = Object.values(updates);
            const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
            
            const result = await database.query(
                `UPDATE guilds SET ${setClause} WHERE id = $1 RETURNING *`,
                [id, ...values]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error updating guild:', error);
            return null;
        }
    }

    static async upsert(guildData) {
        const existing = await this.findById(guildData.id);
        if (existing) {
            return await this.update(guildData.id, guildData);
        } else {
            return await this.create(guildData);
        }
    }
}

export class User {
    static async findById(id) {
        try {
            const result = await database.query('SELECT * FROM users WHERE id = $1', [id]);
            return result.rows[0] || null;
        } catch (error) {
            logger.error('Error finding user by ID:', error);
            return null;
        }
    }

    static async create(userData) {
        try {
            const { id, username, discriminator, globalName, displayName, avatarHash } = userData;
            const result = await database.query(
                `INSERT INTO users (id, username, discriminator, global_name, display_name, avatar_hash) 
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
                [id, username, discriminator, globalName, displayName, avatarHash]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error creating user:', error);
            return null;
        }
    }

    static async update(id, updates) {
        try {
            const fields = Object.keys(updates);
            const values = Object.values(updates);
            const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
            
            const result = await database.query(
                `UPDATE users SET ${setClause} WHERE id = $1 RETURNING *`,
                [id, ...values]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error updating user:', error);
            return null;
        }
    }

    static async upsert(userData) {
        const existing = await this.findById(userData.id);
        if (existing) {
            return await this.update(userData.id, userData);
        } else {
            return await this.create(userData);
        }
    }
}

export class PersonalChannel {
    static async findById(id) {
        try {
            const result = await database.query('SELECT * FROM personal_channels WHERE id = $1', [id]);
            return result.rows[0] || null;
        } catch (error) {
            logger.error('Error finding personal channel by ID:', error);
            return null;
        }
    }

    static async findByDiscordId(discordChannelId) {
        try {
            const result = await database.query(
                'SELECT * FROM personal_channels WHERE discord_channel_id = $1',
                [discordChannelId]
            );
            return result.rows[0] || null;
        } catch (error) {
            logger.error('Error finding personal channel by Discord ID:', error);
            return null;
        }
    }

    static async findActiveByOwner(ownerId, guildId) {
        try {
            const result = await database.query(
                'SELECT * FROM personal_channels WHERE owner_id = $1 AND guild_id = $2 AND status = $3 ORDER BY created_at DESC',
                [ownerId, guildId, 'active']
            );
            return result.rows;
        } catch (error) {
            logger.error('Error finding active channels by owner:', error);
            return [];
        }
    }

    static async countActiveByGuild(guildId) {
        try {
            const result = await database.query(
                'SELECT COUNT(*) as count FROM personal_channels WHERE guild_id = $1 AND status = $2',
                [guildId, 'active']
            );
            return parseInt(result.rows[0].count);
        } catch (error) {
            logger.error('Error counting active channels:', error);
            return 0;
        }
    }

    static async create(channelData) {
        try {
            const {
                discordChannelId,
                guildId,
                ownerId,
                channelName,
                autoDeleteAt = null
            } = channelData;

            const result = await database.query(
                `INSERT INTO personal_channels 
                 (discord_channel_id, guild_id, owner_id, channel_name, auto_delete_at) 
                 VALUES ($1, $2, $3, $4, $5) RETURNING *`,
                [discordChannelId, guildId, ownerId, channelName, autoDeleteAt]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error creating personal channel:', error);
            return null;
        }
    }

    static async update(id, updates) {
        try {
            const fields = Object.keys(updates);
            const values = Object.values(updates);
            const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
            
            const result = await database.query(
                `UPDATE personal_channels SET ${setClause} WHERE id = $1 RETURNING *`,
                [id, ...values]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error updating personal channel:', error);
            return null;
        }
    }

    static async updateActivity(id) {
        try {
            const result = await database.query(
                'UPDATE personal_channels SET last_activity = CURRENT_TIMESTAMP WHERE id = $1 RETURNING *',
                [id]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error updating channel activity:', error);
            return null;
        }
    }

    static async markForCleanup(id) {
        try {
            const result = await database.query(
                'UPDATE personal_channels SET status = $1 WHERE id = $2 RETURNING *',
                ['cleanup', id]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error marking channel for cleanup:', error);
            return null;
        }
    }

    static async delete(id) {
        try {
            const result = await database.query(
                'DELETE FROM personal_channels WHERE id = $1 RETURNING *',
                [id]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error deleting personal channel:', error);
            return null;
        }
    }

    static async findExpiredChannels() {
        try {
            const result = await database.query(
                `SELECT * FROM personal_channels 
                 WHERE status = 'active' 
                 AND auto_delete_at IS NOT NULL 
                 AND auto_delete_at < CURRENT_TIMESTAMP`
            );
            return result.rows;
        } catch (error) {
            logger.error('Error finding expired channels:', error);
            return [];
        }
    }

    static async findInactiveChannels(inactivityThreshold) {
        try {
            const result = await database.query(
                `SELECT * FROM personal_channels 
                 WHERE status = 'active' 
                 AND last_activity < $1`,
                [new Date(Date.now() - inactivityThreshold)]
            );
            return result.rows;
        } catch (error) {
            logger.error('Error finding inactive channels:', error);
            return [];
        }
    }

    static async getChannelStats(guildId = null) {
        try {
            const result = await database.query(
                'SELECT * FROM get_channel_stats($1)',
                [guildId]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error getting channel stats:', error);
            return null;
        }
    }
}

export class MusicQueue {
    static async findByChannel(channelId) {
        try {
            const result = await database.query(
                'SELECT * FROM music_queue WHERE channel_id = $1 ORDER BY position ASC',
                [channelId]
            );
            return result.rows;
        } catch (error) {
            logger.error('Error finding queue by channel:', error);
            return [];
        }
    }

    static async getCurrentSong(channelId) {
        try {
            const result = await database.query(
                'SELECT * FROM music_queue WHERE channel_id = $1 AND status = $2 ORDER BY position ASC LIMIT 1',
                [channelId, 'playing']
            );
            return result.rows[0] || null;
        } catch (error) {
            logger.error('Error getting current song:', error);
            return null;
        }
    }

    static async add(queueData) {
        try {
            const {
                channelId,
                userId,
                position,
                title,
                artist,
                duration,
                url,
                source,
                thumbnailUrl,
                metadata = {}
            } = queueData;

            const result = await database.query(
                `INSERT INTO music_queue 
                 (channel_id, user_id, position, title, artist, duration, url, source, thumbnail_url, metadata)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
                [channelId, userId, position, title, artist, duration, url, source, thumbnailUrl, JSON.stringify(metadata)]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error adding to queue:', error);
            return null;
        }
    }

    static async getNextPosition(channelId) {
        try {
            const result = await database.query(
                'SELECT COALESCE(MAX(position), -1) + 1 as next_position FROM music_queue WHERE channel_id = $1',
                [channelId]
            );
            return result.rows[0].next_position;
        } catch (error) {
            logger.error('Error getting next position:', error);
            return 0;
        }
    }

    static async updateStatus(id, status) {
        try {
            const playedAt = status === 'playing' ? new Date() : null;
            const result = await database.query(
                'UPDATE music_queue SET status = $1, played_at = $2 WHERE id = $3 RETURNING *',
                [status, playedAt, id]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error updating queue item status:', error);
            return null;
        }
    }

    static async remove(id) {
        try {
            const result = await database.query(
                'DELETE FROM music_queue WHERE id = $1 RETURNING *',
                [id]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error removing from queue:', error);
            return null;
        }
    }

    static async clearChannel(channelId) {
        try {
            const result = await database.query(
                'DELETE FROM music_queue WHERE channel_id = $1',
                [channelId]
            );
            return result.rowCount;
        } catch (error) {
            logger.error('Error clearing channel queue:', error);
            return 0;
        }
    }

    static async shuffle(channelId) {
        try {
            await database.transaction(async (client) => {
                // Get all pending songs
                const queue = await client.query(
                    'SELECT id FROM music_queue WHERE channel_id = $1 AND status = $2 ORDER BY position',
                    [channelId, 'pending']
                );

                // Shuffle the positions
                const shuffled = queue.rows.sort(() => Math.random() - 0.5);
                
                // Update positions
                for (let i = 0; i < shuffled.length; i++) {
                    await client.query(
                        'UPDATE music_queue SET position = $1 WHERE id = $2',
                        [i + 1, shuffled[i].id]
                    );
                }
            });
            return true;
        } catch (error) {
            logger.error('Error shuffling queue:', error);
            return false;
        }
    }
}

export class ActivityLog {
    static async log(logData) {
        try {
            const { guildId, userId, channelId, action, details = {} } = logData;
            
            const result = await database.query(
                'INSERT INTO activity_logs (guild_id, user_id, channel_id, action, details) VALUES ($1, $2, $3, $4, $5) RETURNING *',
                [guildId, userId, channelId, action, JSON.stringify(details)]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error logging activity:', error);
            return null;
        }
    }

    static async getRecentActivity(guildId, limit = 50) {
        try {
            const result = await database.query(
                'SELECT * FROM activity_logs WHERE guild_id = $1 ORDER BY timestamp DESC LIMIT $2',
                [guildId, limit]
            );
            return result.rows;
        } catch (error) {
            logger.error('Error getting recent activity:', error);
            return [];
        }
    }

    static async getUserActivity(userId, limit = 50) {
        try {
            const result = await database.query(
                'SELECT * FROM activity_logs WHERE user_id = $1 ORDER BY timestamp DESC LIMIT $2',
                [userId, limit]
            );
            return result.rows;
        } catch (error) {
            logger.error('Error getting user activity:', error);
            return [];
        }
    }
}

export class GuildConfiguration {
    static async findByGuild(guildId) {
        try {
            const result = await database.query(
                'SELECT * FROM guild_configurations WHERE guild_id = $1',
                [guildId]
            );
            return result.rows[0] || null;
        } catch (error) {
            logger.error('Error finding guild configuration:', error);
            return null;
        }
    }

    static async create(configData) {
        try {
            const { guildId, adminRoleIds = [], djRoleIds = [], blacklistedUsers = [], allowedChannels = [], settings = {} } = configData;
            
            const result = await database.query(
                `INSERT INTO guild_configurations 
                 (guild_id, admin_role_ids, dj_role_ids, blacklisted_users, allowed_channels, settings)
                 VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
                [guildId, adminRoleIds, djRoleIds, blacklistedUsers, allowedChannels, JSON.stringify(settings)]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error creating guild configuration:', error);
            return null;
        }
    }

    static async update(guildId, updates) {
        try {
            const fields = Object.keys(updates);
            const values = Object.values(updates);
            const setClause = fields.map((field, index) => `${field} = $${index + 2}`).join(', ');
            
            const result = await database.query(
                `UPDATE guild_configurations SET ${setClause} WHERE guild_id = $1 RETURNING *`,
                [guildId, ...values]
            );
            return result.rows[0];
        } catch (error) {
            logger.error('Error updating guild configuration:', error);
            return null;
        }
    }

    static async upsert(configData) {
        const existing = await this.findByGuild(configData.guildId);
        if (existing) {
            return await this.update(configData.guildId, configData);
        } else {
            return await this.create(configData);
        }
    }
}