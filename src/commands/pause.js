import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('pause')
        .setDescription('Pause or resume playback in your personal music channel'),
    
    aliases: ['resume', 'unpause'],
    cooldown: 2,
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
                content: '❌ You must be in a voice channel to use playback controls.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to control playback. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Check if user owns the channel
            if (personalChannel.owner_id !== member.user.id) {
                return replyFunction({
                    content: '❌ Only the channel owner can control playback in this personal music channel.',
                    ephemeral: true
                });
            }

            // Update channel activity
            await PersonalChannel.updateActivity(personalChannel.id);

            // Toggle pause using MusicManager
            const result = await member.client.musicManager.togglePause(personalChannel.id);

            if (result.success) {
                const embed = new EmbedBuilder()
                    .setColor(result.paused ? 0xffff00 : 0x00ff00)
                    .setTitle(result.paused ? '⏸️ Playback Paused' : '▶️ Playback Resumed')
                    .setDescription(result.message)
                    .addFields(
                        {
                            name: '👤 Action by',
                            value: member.displayName || member.user.username,
                            inline: true
                        },
                        {
                            name: '🎮 Controls',
                            value: result.paused ? 
                                '`!pause` - Resume playback\n`!skip` - Skip current song\n`!stop` - Stop playback' :
                                '`!pause` - Pause playback\n`!skip` - Skip current song\n`!volume` - Adjust volume',
                            inline: true
                        }
                    )
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('pause', member.user.id, member.guild.id, true);

            } else {
                const embed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Playback Control Failed')
                    .setDescription(result.message)
                    .addFields({
                        name: '💡 Tip',
                        value: 'Make sure there is music playing in your channel. Use `!play <song>` to add music.',
                        inline: false
                    })
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('pause', member.user.id, member.guild.id, false, new Error(result.message));
            }

        } catch (error) {
            logger.error('Error in pause command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while controlling playback. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('pause', member.user.id, member.guild.id, false, error);
        }
    }
};