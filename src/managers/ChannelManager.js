import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { PersonalChannel, Guild, User } from '../database/models.js';
import { logger } from '../utils/logger.js';
import Semaphore from 'semaphore';

export class ChannelManager {
    constructor(client) {
        this.client = client;
        // Semaphore to prevent concurrent channel creation conflicts
        this.channelCreationSemaphore = Semaphore(1);
        
        // Map to track channel creation requests per guild
        this.creationQueue = new Map();
    }

    /**
     * Creates a personal music channel for a user
     * @param {GuildMember} member - The guild member requesting the channel
     * @param {string} query - Optional music query to play immediately
     * @returns {Promise<Object>} Result object with success status and channel info
     */
    async createPersonalChannel(member, query = null) {
        return new Promise((resolve, reject) => {
            this.channelCreationSemaphore.take(async () => {
                try {
                    const result = await this._createPersonalChannelInternal(member, query);
                    this.channelCreationSemaphore.leave();
                    resolve(result);
                } catch (error) {
                    this.channelCreationSemaphore.leave();
                    reject(error);
                }
            });
        });
    }

    async _createPersonalChannelInternal(member, query) {
        const guild = member.guild;
        const user = member.user;

        try {
            // Check if user already has active channels
            const existingChannels = await PersonalChannel.findActiveByOwner(user.id, guild.id);
            const guildConfig = await Guild.findById(guild.id);
            const maxChannelsPerUser = guildConfig?.max_channels_per_user || 3;

            if (existingChannels.length >= maxChannelsPerUser) {
                return {
                    success: false,
                    message: `❌ You already have ${existingChannels.length} active music channels. Maximum allowed: ${maxChannelsPerUser}`,
                    existingChannels: existingChannels.map(ch => ({
                        id: ch.discord_channel_id,
                        name: ch.channel_name
                    }))
                };
            }

            // Check guild channel limits
            const activeChannelCount = await PersonalChannel.countActiveByGuild(guild.id);
            const maxChannelsPerGuild = parseInt(process.env.MAX_CHANNELS_PER_SERVER) || 50;

            if (activeChannelCount >= maxChannelsPerGuild) {
                return {
                    success: false,
                    message: `❌ Server has reached the maximum number of active music channels (${maxChannelsPerGuild}).`
                };
            }

            // Generate unique channel name
            const channelName = await this.generateChannelName(user, guild);

            // Get or create default category
            let categoryChannel = null;
            if (guildConfig?.default_category_id) {
                categoryChannel = guild.channels.cache.get(guildConfig.default_category_id);
            }

            // Create Discord voice channel with proper permissions
            const voiceChannel = await guild.channels.create({
                name: channelName,
                type: ChannelType.GuildVoice,
                parent: categoryChannel,
                permissionOverwrites: [
                    {
                        id: guild.id, // @everyone role
                        deny: [PermissionFlagsBits.Connect],
                    },
                    {
                        id: user.id, // Channel owner
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.Connect,
                            PermissionFlagsBits.Speak,
                            PermissionFlagsBits.UseVAD,
                            PermissionFlagsBits.ManageChannels,
                            PermissionFlagsBits.MoveMembers,
                            PermissionFlagsBits.MuteMembers,
                            PermissionFlagsBits.DeafenMembers
                        ],
                    },
                    {
                        id: this.client.user.id, // Bot permissions
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.Connect,
                            PermissionFlagsBits.Speak,
                            PermissionFlagsBits.UseVAD,
                            PermissionFlagsBits.ManageChannels
                        ],
                    }
                ],
                reason: `Personal music channel for ${user.tag}`
            });

            // Create corresponding text channel for music controls
            const textChannel = await guild.channels.create({
                name: `${channelName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-controls`,
                type: ChannelType.GuildText,
                parent: categoryChannel,
                permissionOverwrites: [
                    {
                        id: guild.id, // @everyone role
                        deny: [PermissionFlagsBits.SendMessages],
                        allow: [PermissionFlagsBits.ViewChannel],
                    },
                    {
                        id: user.id, // Channel owner
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.SendMessages,
                            PermissionFlagsBits.ManageMessages,
                            PermissionFlagsBits.EmbedLinks,
                            PermissionFlagsBits.AttachFiles,
                            PermissionFlagsBits.UseExternalEmojis
                        ],
                    },
                    {
                        id: this.client.user.id, // Bot permissions
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.SendMessages,
                            PermissionFlagsBits.ManageMessages,
                            PermissionFlagsBits.EmbedLinks,
                            PermissionFlagsBits.UseExternalEmojis
                        ],
                    }
                ],
                topic: `Music controls for ${channelName} | Owner: ${user.tag}`,
                reason: `Control channel for personal music channel ${channelName}`
            });

            // Calculate auto-delete time
            const autoDeleteTimeout = guildConfig?.auto_delete_timeout || parseInt(process.env.CHANNEL_INACTIVE_TIMEOUT) || 900000; // 15 minutes
            const autoDeleteAt = new Date(Date.now() + autoDeleteTimeout);

            // Save to database
            const personalChannel = await PersonalChannel.create({
                discordChannelId: voiceChannel.id,
                guildId: guild.id,
                ownerId: user.id,
                channelName: channelName,
                autoDeleteAt: autoDeleteAt
            });

            if (!personalChannel) {
                // Cleanup Discord channels if database save failed
                await voiceChannel.delete().catch(console.error);
                await textChannel.delete().catch(console.error);
                throw new Error('Failed to save channel to database');
            }

            // Store text channel reference
            personalChannel.textChannelId = textChannel.id;

            // Send welcome message to text channel
            await this.sendWelcomeMessage(textChannel, member, personalChannel);

            // Log channel creation
            logger.logVoiceEvent('channel_created', voiceChannel.id, guild.id, user.id, {
                channelName: channelName,
                textChannelId: textChannel.id,
                autoDeleteAt: autoDeleteAt
            });

            // If query provided, add to queue
            let queueResult = null;
            if (query && query.trim()) {
                try {
                    queueResult = await this.client.musicManager.addToQueue(personalChannel.id, user.id, query);
                    if (queueResult.success) {
                        logger.info(`Successfully added song to new channel: ${queueResult.queueItem?.title}`);
                    }
                } catch (error) {
                    logger.warn('Failed to add initial song to queue:', error);
                }
            }

            return {
                success: true,
                message: `🎵 Created your personal music channel: **${channelName}**`,
                voiceChannel: {
                    id: voiceChannel.id,
                    name: voiceChannel.name,
                    url: `https://discord.com/channels/${guild.id}/${voiceChannel.id}`
                },
                textChannel: {
                    id: textChannel.id,
                    name: textChannel.name,
                    url: `https://discord.com/channels/${guild.id}/${textChannel.id}`
                },
                personalChannel: personalChannel,
                queueResult: queueResult
            };

        } catch (error) {
            logger.error('Error creating personal channel:', error);
            throw error;
        }
    }

    /**
     * Generates a unique channel name for the user
     */
    async generateChannelName(user, guild) {
        const guildConfig = await Guild.findById(guild.id);
        const nameFormat = guildConfig?.channel_naming_format || "[USERNAME]'s Music Channel";
        
        // Replace USERNAME placeholder
        const baseName = nameFormat.replace('[USERNAME]', user.displayName || user.username);
        
        // Check for existing channels with the same name
        const existingChannels = guild.channels.cache
            .filter(ch => ch.name.startsWith(baseName))
            .map(ch => ch.name);

        if (!existingChannels.includes(baseName)) {
            return baseName;
        }

        // Generate numbered version
        let counter = 2;
        let uniqueName = `${baseName} ${counter}`;
        
        while (existingChannels.includes(uniqueName)) {
            counter++;
            uniqueName = `${baseName} ${counter}`;
        }

        return uniqueName;
    }

    /**
     * Sends welcome message to the text channel
     */
    async sendWelcomeMessage(textChannel, member, personalChannel) {
        try {
            const embed = {
                color: 0x00ff00,
                title: '🎵 Welcome to Your Personal Music Channel!',
                description: `Welcome ${member}! This is your personal music space.`,
                fields: [
                    {
                        name: '🎮 Basic Commands',
                        value: [
                            '`!play <song>` - Add a song to your queue',
                            '`!skip` - Skip the current song',
                            '`!queue` - Show your music queue',
                            '`!volume <1-100>` - Adjust volume',
                            '`!loop` - Toggle loop mode'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '⚙️ Channel Controls',
                        value: [
                            '`!invite @user` - Invite someone to your channel',
                            '`!kick @user` - Remove someone from your channel',
                            '`!lock` - Lock your channel (owner only)',
                            '`!unlock` - Unlock your channel'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: 'ℹ️ Information',
                        value: `• This channel will auto-delete after 15 minutes of inactivity\n• You have full control over this channel\n• Join the voice channel above to start listening!`,
                        inline: false
                    }
                ],
                footer: {
                    text: `Channel ID: ${personalChannel.id} | Created at`,
                    icon_url: member.user.displayAvatarURL()
                },
                timestamp: new Date().toISOString()
            };

            await textChannel.send({
                content: `${member}`,
                embeds: [embed]
            });

        } catch (error) {
            logger.error('Error sending welcome message:', error);
        }
    }

    /**
     * Clean up expired channels
     */
    async cleanupExpiredChannels() {
        try {
            const expiredChannels = await PersonalChannel.findExpiredChannels();
            
            if (expiredChannels.length === 0) {
                return { cleaned: 0, errors: 0 };
            }

            logger.info(`Found ${expiredChannels.length} expired channels to clean up`);

            let cleaned = 0;
            let errors = 0;

            for (const channelData of expiredChannels) {
                try {
                    await this.deletePersonalChannel(channelData.discord_channel_id, 'Auto-cleanup (expired)');
                    cleaned++;
                } catch (error) {
                    logger.error(`Error cleaning up channel ${channelData.discord_channel_id}:`, error);
                    errors++;
                }
            }

            logger.info(`Channel cleanup completed: ${cleaned} cleaned, ${errors} errors`);
            return { cleaned, errors };

        } catch (error) {
            logger.error('Error in cleanupExpiredChannels:', error);
            return { cleaned: 0, errors: 1 };
        }
    }

    /**
     * Clean up inactive channels (no users present)
     */
    async cleanupInactiveChannels() {
        try {
            const inactivityThreshold = parseInt(process.env.CHANNEL_INACTIVE_TIMEOUT) || 900000; // 15 minutes
            const inactiveChannels = await PersonalChannel.findInactiveChannels(inactivityThreshold);

            let cleaned = 0;
            let errors = 0;

            for (const channelData of inactiveChannels) {
                try {
                    // Check if Discord channel still exists and is empty
                    const discordChannel = this.client.channels.cache.get(channelData.discord_channel_id);
                    
                    if (!discordChannel || discordChannel.members.size === 0) {
                        await this.deletePersonalChannel(channelData.discord_channel_id, 'Auto-cleanup (inactive)');
                        cleaned++;
                    } else {
                        // Update activity since channel has users
                        await PersonalChannel.updateActivity(channelData.id);
                    }
                } catch (error) {
                    logger.error(`Error processing inactive channel ${channelData.discord_channel_id}:`, error);
                    errors++;
                }
            }

            if (cleaned > 0) {
                logger.info(`Inactive channel cleanup completed: ${cleaned} cleaned, ${errors} errors`);
            }

            return { cleaned, errors };

        } catch (error) {
            logger.error('Error in cleanupInactiveChannels:', error);
            return { cleaned: 0, errors: 1 };
        }
    }

    /**
     * Delete a personal channel
     */
    async deletePersonalChannel(discordChannelId, reason = 'Manual deletion') {
        try {
            // Get channel data from database
            const channelData = await PersonalChannel.findByDiscordId(discordChannelId);
            
            if (!channelData) {
                logger.warn(`Channel ${discordChannelId} not found in database`);
                return false;
            }

            // Get Discord channel
            const discordChannel = this.client.channels.cache.get(discordChannelId);
            
            if (discordChannel) {
                // Find and delete associated text channel
                const guild = discordChannel.guild;
                const textChannelName = `${discordChannel.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-controls`;
                const textChannel = guild.channels.cache.find(ch => 
                    ch.name === textChannelName && ch.type === ChannelType.GuildText
                );

                // Stop music if playing
                if (this.client.musicManager) {
                    await this.client.musicManager.stopMusic(channelData.id);
                }

                // Delete Discord channels
                if (textChannel) {
                    await textChannel.delete(reason);
                }
                await discordChannel.delete(reason);
            }

            // Remove from database
            await PersonalChannel.delete(channelData.id);

            logger.logVoiceEvent('channel_deleted', discordChannelId, channelData.guild_id, channelData.owner_id, {
                reason: reason,
                channelName: channelData.channel_name
            });

            return true;

        } catch (error) {
            logger.error(`Error deleting personal channel ${discordChannelId}:`, error);
            throw error;
        }
    }

    /**
     * Update channel activity timestamp
     */
    async updateChannelActivity(discordChannelId) {
        try {
            const channelData = await PersonalChannel.findByDiscordId(discordChannelId);
            if (channelData) {
                await PersonalChannel.updateActivity(channelData.id);
            }
        } catch (error) {
            logger.error(`Error updating channel activity for ${discordChannelId}:`, error);
        }
    }

    /**
     * Get channel statistics
     */
    async getChannelStats(guildId = null) {
        try {
            return await PersonalChannel.getChannelStats(guildId);
        } catch (error) {
            logger.error('Error getting channel statistics:', error);
            return null;
        }
    }
}