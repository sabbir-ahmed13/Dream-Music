import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel, MusicQueue } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('queue')
        .setDescription('Show the current music queue in your personal channel')
        .addIntegerOption(option =>
            option.setName('page')
                .setDescription('Page number to display')
                .setMinValue(1)
                .setRequired(false)
        ),
    
    aliases: ['q', 'list'],
    cooldown: 3,
    permissions: [],

    async execute(interaction, args) {
        let member;
        let replyFunction;
        let page = 1;

        if (interaction.isCommand?.()) {
            member = interaction.member;
            page = interaction.options.getInteger('page') || 1;
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            member = message.member;
            page = parseInt(args?.[0]) || 1;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        // Check if user is in a voice channel
        if (!member.voice.channel) {
            return replyFunction({
                content: '❌ You must be in a voice channel to view the queue.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to view the queue. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Get queue from MusicManager
            const queueItems = await member.client.musicManager.getQueue(personalChannel.id);

            if (!queueItems || queueItems.length === 0) {
                const embed = new EmbedBuilder()
                    .setColor(0xffff00)
                    .setTitle('📭 Queue Empty')
                    .setDescription('No songs in the queue. Use `!play <song>` to add music!')
                    .addFields({
                        name: '💡 Tips',
                        value: [
                            '• `!play <song name>` - Search and add songs',
                            '• `!play <URL>` - Add from YouTube/Spotify links',
                            '• `!pplay <song>` - Create new channel and play'
                        ].join('\n'),
                        inline: false
                    })
                    .setTimestamp();

                return replyFunction({
                    embeds: [embed]
                });
            }

            // Pagination settings
            const itemsPerPage = 10;
            const totalPages = Math.ceil(queueItems.length / itemsPerPage);
            
            if (page > totalPages) {
                page = totalPages;
            }

            const startIndex = (page - 1) * itemsPerPage;
            const endIndex = startIndex + itemsPerPage;
            const pageItems = queueItems.slice(startIndex, endIndex);

            // Get current song
            const currentSong = queueItems.find(item => item.status === 'playing');

            // Build embed
            const embed = new EmbedBuilder()
                .setColor(0x0099ff)
                .setTitle(`🎵 Music Queue - ${personalChannel.channel_name}`)
                .setDescription(`**Total Songs:** ${queueItems.length} | **Page:** ${page}/${totalPages}`)
                .setTimestamp();

            // Add current song if exists
            if (currentSong) {
                embed.addFields({
                    name: '🎶 Now Playing',
                    value: `**${currentSong.title}**\n👤 ${currentSong.artist || 'Unknown Artist'}\n⏱️ ${this.formatDuration(currentSong.duration)}`,
                    inline: false
                });
            }

            // Add queued songs
            if (pageItems.length > 0) {
                const queueList = pageItems
                    .filter(item => item.status === 'pending')
                    .map((item, index) => {
                        const position = startIndex + index + 1;
                        const duration = this.formatDuration(item.duration);
                        return `\`${position}.\` **${item.title}**\n👤 ${item.artist || 'Unknown Artist'} | ⏱️ ${duration}`;
                    })
                    .join('\n\n');

                if (queueList) {
                    embed.addFields({
                        name: '📝 Up Next',
                        value: queueList,
                        inline: false
                    });
                }
            }

            // Add pagination footer
            if (totalPages > 1) {
                embed.setFooter({
                    text: `Page ${page}/${totalPages} | Use !queue ${page + 1} for next page`,
                    iconURL: member.user.displayAvatarURL()
                });
            } else {
                embed.setFooter({
                    text: `Requested by ${member.displayName || member.user.username}`,
                    iconURL: member.user.displayAvatarURL()
                });
            }

            // Add queue controls info
            embed.addFields({
                name: '🎮 Queue Controls',
                value: [
                    '`!skip` - Skip current song',
                    '`!pause` - Pause/resume playback',
                    '`!shuffle` - Shuffle queue',
                    '`!volume <1-100>` - Adjust volume',
                    '`!loop` - Toggle loop mode'
                ].join(' • '),
                inline: false
            });

            await replyFunction({
                embeds: [embed]
            });

            logger.logCommand('queue', member.user.id, member.guild.id, true);

        } catch (error) {
            logger.error('Error in queue command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while loading the queue. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('queue', member.user.id, member.guild.id, false, error);
        }
    },

    formatDuration(seconds) {
        if (!seconds) return '0:00';
        
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = seconds % 60;
        return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
    }
};