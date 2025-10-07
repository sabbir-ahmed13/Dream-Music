import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, ChannelType } from 'discord.js';
import { Guild } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('panel')
        .setDescription('Open the server administration panel for bot configuration')
        .setDefaultMemberPermissions('0'), // Admin only by default
    
    // Command aliases for prefix commands
    aliases: ['admin', 'config', 'settings'],
    
    // Cooldown in seconds
    cooldown: 10,
    
    // Permissions required
    permissions: ['ManageGuild'],

    async execute(interaction, args) {
        // Handle both slash commands and prefix commands
        let member;
        let replyFunction;
        let editFunction;
        let followUpFunction;

        if (interaction.isCommand?.()) {
            // Slash command
            member = interaction.member;
            replyFunction = (content) => interaction.reply(content);
            editFunction = (content) => interaction.editReply(content);
            followUpFunction = (content) => interaction.followUp(content);
        } else {
            // Prefix command (interaction is actually message)
            const message = interaction;
            member = message.member;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
            editFunction = async (content) => {
                const sentMessage = await message.channel.messages.fetch({ limit: 1 });
                return sentMessage.first()?.edit(content);
            };
            followUpFunction = (content) => message.channel.send(content);
        }

        // Check permissions
        const hasPermission = await member.client.permissionManager.canManageBot(member);
        
        if (!hasPermission) {
            return replyFunction({
                content: '❌ You need **Manage Server** permission or an admin role to use this command.',
                ephemeral: true
            });
        }

        try {
            // Get current guild configuration
            const guildConfig = await Guild.findById(member.guild.id);
            const permConfig = await member.client.permissionManager.getGuildConfig(member.guild.id);
            const channelStats = await member.client.channelManager.getChannelStats(member.guild.id);

            // Create main panel embed
            const mainEmbed = await this.createMainPanelEmbed(member.guild, guildConfig, permConfig, channelStats);
            
            // Create action rows with buttons and select menus
            const components = this.createPanelComponents();

            await replyFunction({
                embeds: [mainEmbed],
                components: components,
                ephemeral: true
            });

            // Create collector for interactions
            const collectorFilter = i => i.user.id === member.user.id;
            const collector = interaction.channel?.createMessageComponentCollector({
                filter: collectorFilter,
                time: 300000 // 5 minutes
            });

            if (collector) {
                collector.on('collect', async (componentInteraction) => {
                    try {
                        await this.handlePanelInteraction(componentInteraction, member);
                    } catch (error) {
                        logger.error('Error handling panel interaction:', error);
                        await componentInteraction.reply({
                            content: '❌ An error occurred while processing your request.',
                            ephemeral: true
                        });
                    }
                });

                collector.on('end', () => {
                    // Disable components when collector expires
                    const disabledComponents = components.map(row => {
                        const newRow = ActionRowBuilder.from(row);
                        newRow.components.forEach(component => {
                            component.setDisabled(true);
                        });
                        return newRow;
                    });

                    editFunction({
                        embeds: [mainEmbed],
                        components: disabledComponents
                    }).catch(() => {}); // Ignore errors if message was deleted
                });
            }

        } catch (error) {
            logger.error('Error in panel command:', error);
            
            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Panel Error')
                .setDescription('Failed to load the administration panel. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed],
                ephemeral: true
            });
        }
    },

    async createMainPanelEmbed(guild, guildConfig, permConfig, channelStats) {
        const embed = new EmbedBuilder()
            .setColor(0x0099ff)
            .setTitle('🎛️ Server Administration Panel')
            .setDescription(`Configuration panel for **${guild.name}**`)
            .setThumbnail(guild.iconURL())
            .addFields(
                {
                    name: '📊 Bot Statistics',
                    value: [
                        `**Total Channels:** ${channelStats?.total_channels || 0}`,
                        `**Active Channels:** ${channelStats?.active_channels || 0}`,
                        `**Avg Queue Size:** ${Math.round(channelStats?.avg_queue_size || 0)}`,
                        `**Songs Played:** ${channelStats?.total_songs_played || 0}`
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '⚙️ Current Settings',
                    value: [
                        `**Prefix:** \`${guildConfig?.prefix || '!'}\``,
                        `**Max Channels/User:** ${guildConfig?.max_channels_per_user || 3}`,
                        `**Auto-delete:** ${Math.round((guildConfig?.auto_delete_timeout || 900000) / 60000)} min`,
                        `**Default Category:** ${guildConfig?.default_category_id ? `<#${guildConfig.default_category_id}>` : 'None'}`
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '🔒 Permission Settings',
                    value: [
                        `**Admin Roles:** ${permConfig?.admin_role_ids?.length || 0}`,
                        `**DJ Roles:** ${permConfig?.dj_role_ids?.length || 0}`,
                        `**Blacklisted Users:** ${permConfig?.blacklisted_users?.length || 0}`,
                        `**Allowed Channels:** ${permConfig?.allowed_channels?.length || 0}`
                    ].join('\\n'),
                    inline: true
                }
            )
            .setFooter({
                text: `Guild ID: ${guild.id} | Panel requested by`,
                iconURL: guild.client.user.displayAvatarURL()
            })
            .setTimestamp();

        return embed;
    },

    createPanelComponents() {
        // Main category select menu
        const categorySelect = new StringSelectMenuBuilder()
            .setCustomId('panel_category')
            .setPlaceholder('Choose a configuration category...')
            .addOptions(
                {
                    label: 'General Settings',
                    description: 'Configure bot prefix, timeouts, and basic settings',
                    value: 'general',
                    emoji: '⚙️'
                },
                {
                    label: 'Channel Management',
                    description: 'Configure channel creation and management settings',
                    value: 'channels',
                    emoji: '📁'
                },
                {
                    label: 'Permissions & Roles',
                    description: 'Manage admin roles, DJ roles, and user permissions',
                    value: 'permissions',
                    emoji: '🔒'
                },
                {
                    label: 'Music Settings',
                    description: 'Configure music playback and audio settings',
                    value: 'music',
                    emoji: '🎵'
                },
                {
                    label: 'Statistics & Logs',
                    description: 'View detailed statistics and activity logs',
                    value: 'stats',
                    emoji: '📊'
                }
            );

        // Quick action buttons
        const quickActions = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('panel_refresh')
                    .setLabel('Refresh')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('🔄'),
                new ButtonBuilder()
                    .setCustomId('panel_cleanup')
                    .setLabel('Cleanup Channels')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji('🧹'),
                new ButtonBuilder()
                    .setCustomId('panel_reset')
                    .setLabel('Reset Config')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji('🔁'),
                new ButtonBuilder()
                    .setCustomId('panel_help')
                    .setLabel('Help')
                    .setStyle(ButtonStyle.Success)
                    .setEmoji('❓')
            );

        return [
            new ActionRowBuilder().addComponents(categorySelect),
            quickActions
        ];
    },

    async handlePanelInteraction(interaction, member) {
        const { customId, values } = interaction;

        if (customId === 'panel_category' && values?.[0]) {
            await this.handleCategorySelection(interaction, member, values[0]);
        } else if (customId.startsWith('panel_')) {
            await this.handleButtonAction(interaction, member, customId);
        }
    },

    async handleCategorySelection(interaction, member, category) {
        await interaction.deferUpdate();

        switch (category) {
            case 'general':
                await this.showGeneralSettings(interaction, member);
                break;
            case 'channels':
                await this.showChannelSettings(interaction, member);
                break;
            case 'permissions':
                await this.showPermissionSettings(interaction, member);
                break;
            case 'music':
                await this.showMusicSettings(interaction, member);
                break;
            case 'stats':
                await this.showStatistics(interaction, member);
                break;
        }
    },

    async handleButtonAction(interaction, member, action) {
        switch (action) {
            case 'panel_refresh':
                await this.refreshPanel(interaction, member);
                break;
            case 'panel_cleanup':
                await this.cleanupChannels(interaction, member);
                break;
            case 'panel_reset':
                await this.resetConfiguration(interaction, member);
                break;
            case 'panel_help':
                await this.showHelp(interaction, member);
                break;
        }
    },

    async showGeneralSettings(interaction, member) {
        const guildConfig = await Guild.findById(member.guild.id);
        
        const embed = new EmbedBuilder()
            .setColor(0x0099ff)
            .setTitle('⚙️ General Settings')
            .setDescription('Configure basic bot settings for your server.')
            .addFields(
                {
                    name: '🏷️ Command Prefix',
                    value: `Current: \`${guildConfig?.prefix || '!'}\`\\nUse \`!setprefix <prefix>\` to change`,
                    inline: true
                },
                {
                    name: '⏰ Auto-delete Timeout',
                    value: `Current: ${Math.round((guildConfig?.auto_delete_timeout || 900000) / 60000)} minutes\\nUse \`!settimeout <minutes>\` to change`,
                    inline: true
                },
                {
                    name: '👥 Max Channels per User',
                    value: `Current: ${guildConfig?.max_channels_per_user || 3}\\nUse \`!setmaxchannels <number>\` to change`,
                    inline: true
                },
                {
                    name: '📁 Default Category',
                    value: guildConfig?.default_category_id 
                        ? `Current: <#${guildConfig.default_category_id}>\\nUse \`!setcategory <category>\` to change`
                        : 'Not set\\nUse \`!setcategory <category>\` to set',
                    inline: false
                }
            )
            .setTimestamp();

        const backButton = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('panel_back')
                    .setLabel('Back to Main Panel')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('⬅️')
            );

        await interaction.editReply({
            embeds: [embed],
            components: [backButton]
        });
    },

    async showChannelSettings(interaction, member) {
        const channelStats = await member.client.channelManager.getChannelStats(member.guild.id);
        
        const embed = new EmbedBuilder()
            .setColor(0x0099ff)
            .setTitle('📁 Channel Management')
            .setDescription('Manage personal music channels and their settings.')
            .addFields(
                {
                    name: '📊 Current Statistics',
                    value: [
                        `**Total Channels:** ${channelStats?.total_channels || 0}`,
                        `**Active Channels:** ${channelStats?.active_channels || 0}`,
                        `**Inactive Channels:** ${channelStats?.inactive_channels || 0}`
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '🧹 Cleanup Actions',
                    value: [
                        '• Clean up expired channels',
                        '• Remove inactive channels',
                        '• Reset all personal channels'
                    ].join('\\n'),
                    inline: true
                }
            )
            .setTimestamp();

        const actionButtons = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('channel_cleanup_expired')
                    .setLabel('Cleanup Expired')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji('🗑️'),
                new ButtonBuilder()
                    .setCustomId('channel_cleanup_inactive')
                    .setLabel('Cleanup Inactive')
                    .setStyle(ButtonStyle.Danger)
                    .setEmoji('💤'),
                new ButtonBuilder()
                    .setCustomId('panel_back')
                    .setLabel('Back')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('⬅️')
            );

        await interaction.editReply({
            embeds: [embed],
            components: [actionButtons]
        });
    },

    async showPermissionSettings(interaction, member) {
        const permConfig = await member.client.permissionManager.getGuildConfig(member.guild.id);
        
        const adminRoles = permConfig?.admin_role_ids?.map(id => `<@&${id}>`).join('\\n') || 'None';
        const djRoles = permConfig?.dj_role_ids?.map(id => `<@&${id}>`).join('\\n') || 'None';
        const blacklistedUsers = permConfig?.blacklisted_users?.length || 0;
        
        const embed = new EmbedBuilder()
            .setColor(0x0099ff)
            .setTitle('🔒 Permissions & Roles')
            .setDescription('Manage who can use and configure the bot.')
            .addFields(
                {
                    name: '👑 Admin Roles',
                    value: adminRoles,
                    inline: true
                },
                {
                    name: '🎧 DJ Roles',
                    value: djRoles,
                    inline: true
                },
                {
                    name: '🚫 Blacklisted Users',
                    value: `${blacklistedUsers} users`,
                    inline: true
                },
                {
                    name: '📝 Management Commands',
                    value: [
                        '`!addrole admin @role` - Add admin role',
                        '`!removerole admin @role` - Remove admin role',
                        '`!addrole dj @role` - Add DJ role',
                        '`!blacklist @user` - Blacklist user',
                        '`!unblacklist @user` - Remove from blacklist'
                    ].join('\\n'),
                    inline: false
                }
            )
            .setTimestamp();

        const backButton = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('panel_back')
                    .setLabel('Back to Main Panel')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('⬅️')
            );

        await interaction.editReply({
            embeds: [embed],
            components: [backButton]
        });
    },

    async showMusicSettings(interaction, member) {
        const embed = new EmbedBuilder()
            .setColor(0x0099ff)
            .setTitle('🎵 Music Settings')
            .setDescription('Configure music playback and audio settings.')
            .addFields(
                {
                    name: '🔊 Audio Settings',
                    value: [
                        `**Default Volume:** ${process.env.DEFAULT_VOLUME || 50}%`,
                        `**Audio Bitrate:** ${process.env.AUDIO_BITRATE || 128}kbps`,
                        `**Max Queue Size:** ${process.env.MAX_QUEUE_SIZE || 100} songs`
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '🌐 Supported Sources',
                    value: [
                        '✅ YouTube (with search)',
                        '✅ Spotify (ad-free playback)',
                        '✅ SoundCloud',
                        '✅ Direct URLs'
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '🎛️ Playback Features',
                    value: [
                        '• Queue management',
                        '• Loop modes (song/queue)',
                        '• Volume control per channel',
                        '• Skip voting system',
                        '• Now playing display'
                    ].join('\\n'),
                    inline: false
                }
            )
            .setTimestamp();

        const backButton = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('panel_back')
                    .setLabel('Back to Main Panel')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('⬅️')
            );

        await interaction.editReply({
            embeds: [embed],
            components: [backButton]
        });
    },

    async showStatistics(interaction, member) {
        const channelStats = await member.client.channelManager.getChannelStats(member.guild.id);
        const botStatus = member.client.status || {};
        
        const embed = new EmbedBuilder()
            .setColor(0x0099ff)
            .setTitle('📊 Bot Statistics')
            .setDescription('Detailed statistics and performance metrics.')
            .addFields(
                {
                    name: '🎵 Channel Statistics',
                    value: [
                        `**Total Created:** ${channelStats?.total_channels || 0}`,
                        `**Currently Active:** ${channelStats?.active_channels || 0}`,
                        `**Average Queue Size:** ${Math.round(channelStats?.avg_queue_size || 0)}`,
                        `**Total Songs Played:** ${channelStats?.total_songs_played || 0}`
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '🤖 Bot Performance',
                    value: [
                        `**Uptime:** ${this.formatUptime(botStatus.uptime || 0)}`,
                        `**Guilds:** ${botStatus.guilds || 0}`,
                        `**Users:** ${botStatus.users || 0}`,
                        `**Voice Connections:** ${botStatus.voiceConnections || 0}`
                    ].join('\\n'),
                    inline: true
                },
                {
                    name: '💾 Memory Usage',
                    value: [
                        `**Used:** ${this.formatBytes(botStatus.memoryUsage?.used || 0)}`,
                        `**Heap Total:** ${this.formatBytes(botStatus.memoryUsage?.heapTotal || 0)}`,
                        `**Heap Used:** ${this.formatBytes(botStatus.memoryUsage?.heapUsed || 0)}`,
                        `**External:** ${this.formatBytes(botStatus.memoryUsage?.external || 0)}`
                    ].join('\\n'),
                    inline: false
                }
            )
            .setTimestamp();

        const backButton = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('panel_back')
                    .setLabel('Back to Main Panel')
                    .setStyle(ButtonStyle.Secondary)
                    .setEmoji('⬅️')
            );

        await interaction.editReply({
            embeds: [embed],
            components: [backButton]
        });
    },

    async refreshPanel(interaction, member) {
        await interaction.deferUpdate();
        
        // Recreate the main panel
        const guildConfig = await Guild.findById(member.guild.id);
        const permConfig = await member.client.permissionManager.getGuildConfig(member.guild.id);
        const channelStats = await member.client.channelManager.getChannelStats(member.guild.id);
        
        const mainEmbed = await this.createMainPanelEmbed(member.guild, guildConfig, permConfig, channelStats);
        const components = this.createPanelComponents();

        await interaction.editReply({
            embeds: [mainEmbed],
            components: components
        });
    },

    async cleanupChannels(interaction, member) {
        await interaction.deferUpdate();
        
        try {
            const result = await member.client.channelManager.cleanupExpiredChannels();
            
            const embed = new EmbedBuilder()
                .setColor(result.cleaned > 0 ? 0x00ff00 : 0xffff00)
                .setTitle('🧹 Channel Cleanup Complete')
                .setDescription(`Cleaned up ${result.cleaned} expired channels.`)
                .addFields({
                    name: '📊 Results',
                    value: [
                        `✅ **Cleaned:** ${result.cleaned}`,
                        `❌ **Errors:** ${result.errors}`
                    ].join('\\n'),
                    inline: false
                })
                .setTimestamp();

            await interaction.followUp({
                embeds: [embed],
                ephemeral: true
            });

        } catch (error) {
            logger.error('Error in channel cleanup:', error);
            
            await interaction.followUp({
                content: '❌ An error occurred during channel cleanup.',
                ephemeral: true
            });
        }
    },

    formatUptime(ms) {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);

        if (days > 0) return `${days}d ${hours % 24}h`;
        if (hours > 0) return `${hours}h ${minutes % 60}m`;
        if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
        return `${seconds}s`;
    },

    formatBytes(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
};