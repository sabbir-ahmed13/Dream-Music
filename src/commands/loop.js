import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('loop')
        .setDescription('Toggle loop mode for your personal music channel')
        .addStringOption(option =>
            option.setName('mode')
                .setDescription('Loop mode to set')
                .setRequired(false)
                .addChoices(
                    { name: 'Off', value: 'off' },
                    { name: 'Song', value: 'song' },
                    { name: 'Queue', value: 'queue' }
                )
        ),
    
    aliases: ['repeat', 'l'],
    cooldown: 2,
    permissions: [],

    async execute(interaction, args) {
        let member;
        let replyFunction;
        let mode;

        if (interaction.isCommand?.()) {
            member = interaction.member;
            mode = interaction.options.getString('mode');
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            member = message.member;
            mode = args?.[0]?.toLowerCase();
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        // Check if user is in a voice channel
        if (!member.voice.channel) {
            return replyFunction({
                content: '❌ You must be in a voice channel to use loop controls.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to control loop mode. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Check if user owns the channel
            if (personalChannel.owner_id !== member.user.id) {
                return replyFunction({
                    content: '❌ Only the channel owner can control loop mode in this personal music channel.',
                    ephemeral: true
                });
            }

            // If no mode provided, cycle through modes or show current
            if (!mode) {
                const currentMode = personalChannel.loop_mode || 'off';
                const nextMode = this.getNextLoopMode(currentMode);
                mode = nextMode;
            }

            // Validate mode
            const validModes = ['off', 'song', 'queue'];
            if (!validModes.includes(mode)) {
                const embed = new EmbedBuilder()
                    .setColor(0x0099ff)
                    .setTitle('🔁 Current Loop Mode')
                    .setDescription(`Current loop mode: **${personalChannel.loop_mode || 'off'}**`)
                    .addFields({
                        name: '📝 Available Modes',
                        value: [
                            '`!loop off` - No looping',
                            '`!loop song` - Repeat current song',
                            '`!loop queue` - Repeat entire queue',
                            '`!loop` - Cycle through modes'
                        ].join('\n'),
                        inline: false
                    })
                    .setTimestamp();

                return replyFunction({
                    embeds: [embed]
                });
            }

            // Update channel activity
            await PersonalChannel.updateActivity(personalChannel.id);

            // Set loop mode using MusicManager
            const result = await member.client.musicManager.setLoopMode(personalChannel.id, mode);

            if (result.success) {
                const embed = new EmbedBuilder()
                    .setColor(0x00ff00)
                    .setTitle('🔁 Loop Mode Updated')
                    .setDescription(result.message)
                    .addFields(
                        {
                            name: '🎵 Current Mode',
                            value: this.getLoopModeDescription(mode),
                            inline: true
                        },
                        {
                            name: '👤 Changed by',
                            value: member.displayName || member.user.username,
                            inline: true
                        },
                        {
                            name: '🎮 Quick Controls',
                            value: [
                                '`!loop` - Cycle modes',
                                '`!loop off` - Turn off loop',
                                '`!loop song` - Repeat song',
                                '`!loop queue` - Repeat queue'
                            ].join('\n'),
                            inline: false
                        }
                    )
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('loop', member.user.id, member.guild.id, true);

            } else {
                const embed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Loop Mode Change Failed')
                    .setDescription(result.message)
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('loop', member.user.id, member.guild.id, false, new Error(result.message));
            }

        } catch (error) {
            logger.error('Error in loop command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while changing loop mode. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('loop', member.user.id, member.guild.id, false, error);
        }
    },

    getNextLoopMode(currentMode) {
        const modes = ['off', 'song', 'queue'];
        const currentIndex = modes.indexOf(currentMode);
        const nextIndex = (currentIndex + 1) % modes.length;
        return modes[nextIndex];
    },

    getLoopModeDescription(mode) {
        const descriptions = {
            'off': '🚫 No looping - Songs play once',
            'song': '🔂 Repeat current song',
            'queue': '🔁 Repeat entire queue'
        };
        return descriptions[mode] || 'Unknown mode';
    }
};