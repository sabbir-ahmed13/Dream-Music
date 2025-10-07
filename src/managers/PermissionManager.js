import { PermissionFlagsBits } from 'discord.js';
import { GuildConfiguration } from '../database/models.js';
import { logger } from '../utils/logger.js';

export class PermissionManager {
    constructor(client) {
        this.client = client;
        this.adminUserIds = process.env.ADMIN_USER_IDS?.split(',') || [];
        this.ownerId = process.env.OWNER_ID;
    }

    /**
     * Check if a user has the required permissions to use a command
     * @param {GuildMember} member - The guild member to check
     * @param {Array} requiredPermissions - Array of required permissions
     * @returns {Promise<boolean>} Whether the user has permission
     */
    async checkPermissions(member, requiredPermissions = []) {
        try {
            // Owner always has permission
            if (member.user.id === this.ownerId) {
                return true;
            }

            // Global admins have all permissions
            if (this.adminUserIds.includes(member.user.id)) {
                return true;
            }

            // Guild owner has all permissions
            if (member.guild.ownerId === member.user.id) {
                return true;
            }

            // Check if user has Administrator permission
            if (member.permissions.has(PermissionFlagsBits.Administrator)) {
                return true;
            }

            // If no specific permissions required, allow everyone
            if (!requiredPermissions || requiredPermissions.length === 0) {
                return true;
            }

            // Get guild configuration
            const guildConfig = await GuildConfiguration.findByGuild(member.guild.id);
            
            if (guildConfig) {
                // Check admin roles
                if (guildConfig.admin_role_ids && guildConfig.admin_role_ids.length > 0) {
                    const hasAdminRole = member.roles.cache.some(role => 
                        guildConfig.admin_role_ids.includes(role.id)
                    );
                    if (hasAdminRole) {
                        return true;
                    }
                }

                // Check if user is blacklisted
                if (guildConfig.blacklisted_users && guildConfig.blacklisted_users.includes(member.user.id)) {
                    return false;
                }

                // Check DJ roles for music commands
                if (requiredPermissions.includes('dj') && guildConfig.dj_role_ids && guildConfig.dj_role_ids.length > 0) {
                    return member.roles.cache.some(role => 
                        guildConfig.dj_role_ids.includes(role.id)
                    );
                }
            }

            // Check specific Discord permissions
            const discordPermissions = requiredPermissions.filter(perm => 
                perm !== 'dj' && perm !== 'admin'
            );

            if (discordPermissions.length > 0) {
                return member.permissions.has(discordPermissions);
            }

            // Default to true if no specific checks fail
            return true;

        } catch (error) {
            logger.error('Error checking permissions:', error);
            return false;
        }
    }

    /**
     * Check if a user is a server administrator
     * @param {GuildMember} member - The guild member to check
     * @returns {Promise<boolean>} Whether the user is an admin
     */
    async isServerAdmin(member) {
        return this.checkPermissions(member, ['admin']);
    }

    /**
     * Check if a user can manage the bot in a server
     * @param {GuildMember} member - The guild member to check
     * @returns {Promise<boolean>} Whether the user can manage the bot
     */
    async canManageBot(member) {
        try {
            // Owner always can
            if (member.user.id === this.ownerId) {
                return true;
            }

            // Global admins can
            if (this.adminUserIds.includes(member.user.id)) {
                return true;
            }

            // Guild owner can
            if (member.guild.ownerId === member.user.id) {
                return true;
            }

            // Users with Administrator permission can
            if (member.permissions.has(PermissionFlagsBits.Administrator)) {
                return true;
            }

            // Users with Manage Server permission can
            if (member.permissions.has(PermissionFlagsBits.ManageGuild)) {
                return true;
            }

            // Check guild-specific admin roles
            const guildConfig = await GuildConfiguration.findByGuild(member.guild.id);
            
            if (guildConfig?.admin_role_ids && guildConfig.admin_role_ids.length > 0) {
                return member.roles.cache.some(role => 
                    guildConfig.admin_role_ids.includes(role.id)
                );
            }

            return false;

        } catch (error) {
            logger.error('Error checking bot management permissions:', error);
            return false;
        }
    }

    /**
     * Check if a user can use music commands
     * @param {GuildMember} member - The guild member to check
     * @returns {Promise<boolean>} Whether the user can use music commands
     */
    async canUseMusic(member) {
        try {
            // Check if user is blacklisted
            const guildConfig = await GuildConfiguration.findByGuild(member.guild.id);
            
            if (guildConfig?.blacklisted_users && guildConfig.blacklisted_users.includes(member.user.id)) {
                return false;
            }

            // Check if channel is restricted
            if (guildConfig?.allowed_channels && guildConfig.allowed_channels.length > 0) {
                if (!guildConfig.allowed_channels.includes(member.voice?.channelId)) {
                    return false;
                }
            }

            // Admins can always use music
            if (await this.canManageBot(member)) {
                return true;
            }

            // Check DJ roles if configured
            if (guildConfig?.dj_role_ids && guildConfig.dj_role_ids.length > 0) {
                return member.roles.cache.some(role => 
                    guildConfig.dj_role_ids.includes(role.id)
                );
            }

            // Default to allowing everyone if no restrictions
            return true;

        } catch (error) {
            logger.error('Error checking music permissions:', error);
            return true; // Default to allowing on error
        }
    }

    /**
     * Add user to blacklist
     * @param {string} guildId - Guild ID
     * @param {string} userId - User ID to blacklist
     * @returns {Promise<boolean>} Success status
     */
    async addUserToBlacklist(guildId, userId) {
        try {
            const guildConfig = await GuildConfiguration.findByGuild(guildId) || { guildId };
            
            if (!guildConfig.blacklisted_users) {
                guildConfig.blacklisted_users = [];
            }
            
            if (!guildConfig.blacklisted_users.includes(userId)) {
                guildConfig.blacklisted_users.push(userId);
                await GuildConfiguration.upsert(guildConfig);
                return true;
            }
            
            return false; // Already blacklisted

        } catch (error) {
            logger.error('Error adding user to blacklist:', error);
            return false;
        }
    }

    /**
     * Remove user from blacklist
     * @param {string} guildId - Guild ID
     * @param {string} userId - User ID to remove from blacklist
     * @returns {Promise<boolean>} Success status
     */
    async removeUserFromBlacklist(guildId, userId) {
        try {
            const guildConfig = await GuildConfiguration.findByGuild(guildId);
            
            if (!guildConfig?.blacklisted_users) {
                return false;
            }
            
            const index = guildConfig.blacklisted_users.indexOf(userId);
            if (index > -1) {
                guildConfig.blacklisted_users.splice(index, 1);
                await GuildConfiguration.upsert(guildConfig);
                return true;
            }
            
            return false; // Not in blacklist

        } catch (error) {
            logger.error('Error removing user from blacklist:', error);
            return false;
        }
    }

    /**
     * Add role to admin roles list
     * @param {string} guildId - Guild ID
     * @param {string} roleId - Role ID to add
     * @returns {Promise<boolean>} Success status
     */
    async addAdminRole(guildId, roleId) {
        try {
            const guildConfig = await GuildConfiguration.findByGuild(guildId) || { guildId };
            
            if (!guildConfig.admin_role_ids) {
                guildConfig.admin_role_ids = [];
            }
            
            if (!guildConfig.admin_role_ids.includes(roleId)) {
                guildConfig.admin_role_ids.push(roleId);
                await GuildConfiguration.upsert(guildConfig);
                return true;
            }
            
            return false; // Already in list

        } catch (error) {
            logger.error('Error adding admin role:', error);
            return false;
        }
    }

    /**
     * Remove role from admin roles list
     * @param {string} guildId - Guild ID
     * @param {string} roleId - Role ID to remove
     * @returns {Promise<boolean>} Success status
     */
    async removeAdminRole(guildId, roleId) {
        try {
            const guildConfig = await GuildConfiguration.findByGuild(guildId);
            
            if (!guildConfig?.admin_role_ids) {
                return false;
            }
            
            const index = guildConfig.admin_role_ids.indexOf(roleId);
            if (index > -1) {
                guildConfig.admin_role_ids.splice(index, 1);
                await GuildConfiguration.upsert(guildConfig);
                return true;
            }
            
            return false; // Not in list

        } catch (error) {
            logger.error('Error removing admin role:', error);
            return false;
        }
    }

    /**
     * Add role to DJ roles list
     * @param {string} guildId - Guild ID
     * @param {string} roleId - Role ID to add
     * @returns {Promise<boolean>} Success status
     */
    async addDJRole(guildId, roleId) {
        try {
            const guildConfig = await GuildConfiguration.findByGuild(guildId) || { guildId };
            
            if (!guildConfig.dj_role_ids) {
                guildConfig.dj_role_ids = [];
            }
            
            if (!guildConfig.dj_role_ids.includes(roleId)) {
                guildConfig.dj_role_ids.push(roleId);
                await GuildConfiguration.upsert(guildConfig);
                return true;
            }
            
            return false; // Already in list

        } catch (error) {
            logger.error('Error adding DJ role:', error);
            return false;
        }
    }

    /**
     * Remove role from DJ roles list
     * @param {string} guildId - Guild ID
     * @param {string} roleId - Role ID to remove
     * @returns {Promise<boolean>} Success status
     */
    async removeDJRole(guildId, roleId) {
        try {
            const guildConfig = await GuildConfiguration.findByGuild(guildId);
            
            if (!guildConfig?.dj_role_ids) {
                return false;
            }
            
            const index = guildConfig.dj_role_ids.indexOf(roleId);
            if (index > -1) {
                guildConfig.dj_role_ids.splice(index, 1);
                await GuildConfiguration.upsert(guildConfig);
                return true;
            }
            
            return false; // Not in list

        } catch (error) {
            logger.error('Error removing DJ role:', error);
            return false;
        }
    }

    /**
     * Get guild configuration summary
     * @param {string} guildId - Guild ID
     * @returns {Promise<Object>} Guild configuration object
     */
    async getGuildConfig(guildId) {
        try {
            return await GuildConfiguration.findByGuild(guildId) || {
                guildId,
                admin_role_ids: [],
                dj_role_ids: [],
                blacklisted_users: [],
                allowed_channels: [],
                settings: {}
            };
        } catch (error) {
            logger.error('Error getting guild config:', error);
            return null;
        }
    }
}