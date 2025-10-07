import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('volume')
        .setDescription('Adjust the volume of your personal music channel')
        .addIntegerOption(option =>
            option.setName('level')
                .setDescription('Volume level (1-100)')
                .setMinValue(1)
                .setMaxValue(100)
                .setRequired(false)
        ),
    
    aliases: ['vol', 'v'],
    cooldown: 2,
    permissions: [],

    async execute(interaction, args) {
        let member;
        let replyFunction;
        let volumeLevel;

        if (interaction.isCommand?.()) {
            member = interaction.member;
            volumeLevel = interaction.options.getInteger('level');
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            member = message.member;
            volumeLevel = args?.[0] ? parseInt(args[0]) : null;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        // Check if user is in a voice channel
        if (!member.voice.channel) {
            return replyFunction({
                content: '❌ You must be in a voice channel to use volume controls.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to adjust volume. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Check if user owns the channel
            if (personalChannel.owner_id !== member.user.id) {
                return replyFunction({
                    content: '❌ Only the channel owner can adjust volume in this personal music channel.',
                    ephemeral: true
                });
            }

            // If no volume level provided, show current volume
            if (volumeLevel === null || volumeLevel === undefined) {
                const embed = new EmbedBuilder()
                    .setColor(0x0099ff)
                    .setTitle('🔊 Current Volume')
                    .setDescription(`Volume is currently set to **${personalChannel.current_volume}%**`)
                    .addFields({
                        name: '📝 Usage',
                        value: '`!volume <1-100>` - Set volume level\n`!volume` - Show current volume',
                        inline: false
                    })
                    .setTimestamp();

                return replyFunction({
                    embeds: [embed]
                });
            }

            // Validate volume level
            if (isNaN(volumeLevel) || volumeLevel < 1 || volumeLevel > 100) {
                return replyFunction({
                    content: '❌ Volume must be a number between 1 and 100.',
                    ephemeral: true
                });
            }

            // Update channel activity
            await PersonalChannel.updateActivity(personalChannel.id);

            // Set volume using MusicManager
            const result = await member.client.musicManager.setVolume(personalChannel.id, volumeLevel);

            if (result.success) {
                // Create volume bar visualization
                const volumeBar = this.createVolumeBar(volumeLevel);
                
                const embed = new EmbedBuilder()
                    .setColor(0x00ff00)
                    .setTitle('🔊 Volume Updated')
                    .setDescription(`${result.message}`)
                    .addFields(
                        {
                            name: '📊 Volume Level',
                            value: `\`${volumeBar}\` ${volumeLevel}%`,
                            inline: false
                        },
                        {
                            name: '👤 Adjusted by',
                            value: member.displayName || member.user.username,
                            inline: true
                        }
                    )
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('volume', member.user.id, member.guild.id, true);

            } else {
                const embed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Volume Adjustment Failed')
                    .setDescription(result.message)
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('volume', member.user.id, member.guild.id, false, new Error(result.message));
            }

        } catch (error) {
            logger.error('Error in volume command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while adjusting the volume. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('volume', member.user.id, member.guild.id, false, error);
        }
    },

    createVolumeBar(volume) {
        const barLength = 20;
        const filledLength = Math.round((volume / 100) * barLength);
        const emptyLength = barLength - filledLength;
        
        const filledBar = '█'.repeat(filledLength);
        const emptyBar = '░'.repeat(emptyLength);
        
        return filledBar + emptyBar;
    }
};