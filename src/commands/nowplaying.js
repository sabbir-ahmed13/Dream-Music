import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('nowplaying')
        .setDescription('Show what is currently playing in your personal music channel'),
    
    aliases: ['np', 'current', 'song'],
    cooldown: 3,
    permissions: [],

    async execute(interaction, args) {
        let member;
        let replyFunction;

        if (interaction.isCommand?.()) {
            member = interaction.member;
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            member = message.member;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        // Check if user is in a voice channel
        if (!member.voice.channel) {
            return replyFunction({
                content: '❌ You must be in a voice channel to view now playing information.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to view now playing. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Get now playing info from MusicManager
            const nowPlayingInfo = await member.client.musicManager.getNowPlaying(personalChannel.id);

            if (!nowPlayingInfo || !nowPlayingInfo.song) {
                const embed = new EmbedBuilder()
                    .setColor(0xffff00)
                    .setTitle('🔇 Nothing Playing')
                    .setDescription('No music is currently playing in this channel.')
                    .addFields(
                        {
                            name: '🎵 Channel Info',
                            value: [
                                `**Channel:** ${personalChannel.channel_name}`,
                                `**Owner:** <@${personalChannel.owner_id}>`,
                                `**Volume:** ${personalChannel.current_volume}%`,
                                `**Loop Mode:** ${personalChannel.loop_mode || 'off'}`
                            ].join('\n'),
                            inline: true
                        },
                        {
                            name: '🎮 Quick Actions',
                            value: [
                                '`!play <song>` - Start playing music',
                                '`!queue` - View queue',
                                '`!volume` - Adjust volume',
                                '`!loop` - Toggle loop mode'
                            ].join('\n'),
                            inline: true
                        }
                    )
                    .setTimestamp();

                return replyFunction({
                    embeds: [embed]
                });
            }

            const { song, channel, progress, duration } = nowPlayingInfo;

            // Create progress bar
            const progressBar = this.createProgressBar(progress, duration);
            const progressTime = `${this.formatTime(progress)} / ${this.formatTime(duration)}`;

            const embed = new EmbedBuilder()
                .setColor(0x00ff00)
                .setTitle('🎶 Now Playing')
                .setDescription(`**${song.title}**`)
                .addFields(
                    {
                        name: '👤 Artist',
                        value: song.artist || 'Unknown Artist',
                        inline: true
                    },
                    {
                        name: '⏱️ Duration',
                        value: this.formatTime(song.duration),
                        inline: true
                    },
                    {
                        name: '🎵 Source',
                        value: this.getSourceEmoji(song.source) + ' ' + song.source.charAt(0).toUpperCase() + song.source.slice(1),
                        inline: true
                    },
                    {
                        name: '📊 Progress',
                        value: `\`${progressBar}\`\n${progressTime}`,
                        inline: false
                    },
                    {
                        name: '🎛️ Channel Settings',
                        value: [
                            `**Volume:** ${channel.current_volume}%`,
                            `**Loop:** ${this.getLoopModeDisplay(channel.loop_mode)}`,
                            `**Paused:** ${channel.is_paused ? '⏸️ Yes' : '▶️ No'}`
                        ].join(' • '),
                        inline: false
                    }
                )
                .setTimestamp();

            // Add thumbnail if available
            if (song.thumbnail_url) {
                embed.setThumbnail(song.thumbnail_url);
            }

            // Add footer with channel info
            embed.setFooter({
                text: `${personalChannel.channel_name} | Requested by`,
                iconURL: member.user.displayAvatarURL()
            });

            // Add queue controls
            embed.addFields({
                name: '🎮 Controls',
                value: [
                    '`!pause` - Pause/Resume',
                    '`!skip` - Next song',
                    '`!volume <1-100>` - Volume',
                    '`!loop` - Loop mode',
                    '`!queue` - View queue'
                ].join(' • '),
                inline: false
            });

            await replyFunction({
                embeds: [embed]
            });

            logger.logCommand('nowplaying', member.user.id, member.guild.id, true);

        } catch (error) {
            logger.error('Error in nowplaying command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while getting now playing information. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('nowplaying', member.user.id, member.guild.id, false, error);
        }
    },

    createProgressBar(progress, duration) {
        if (!duration || duration === 0) {
            return '█'.repeat(20);
        }

        const barLength = 20;
        const progressPercentage = Math.min(progress / duration, 1);
        const filledLength = Math.floor(progressPercentage * barLength);
        const emptyLength = barLength - filledLength;

        const filled = '█'.repeat(filledLength);
        const empty = '░'.repeat(emptyLength);

        return filled + empty;
    },

    formatTime(seconds) {
        if (!seconds || seconds < 0) return '0:00';

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const remainingSeconds = Math.floor(seconds % 60);

        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
        } else {
            return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
        }
    },

    getSourceEmoji(source) {
        const emojis = {
            'youtube': '🎥',
            'spotify': '🎵',
            'soundcloud': '🔊',
            'direct_url': '🌐'
        };
        return emojis[source] || '🎶';
    },

    getLoopModeDisplay(loopMode) {
        const modes = {
            'off': '🚫 Off',
            'song': '🔂 Song',
            'queue': '🔁 Queue'
        };
        return modes[loopMode] || '🚫 Off';
    }
};