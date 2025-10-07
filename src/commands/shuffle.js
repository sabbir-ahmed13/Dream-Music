import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('shuffle')
        .setDescription('Shuffle the queue in your personal music channel'),
    
    aliases: ['sh', 'random'],
    cooldown: 5,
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
                content: '❌ You must be in a voice channel to shuffle the queue.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to shuffle the queue. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Check if user owns the channel
            if (personalChannel.owner_id !== member.user.id) {
                return replyFunction({
                    content: '❌ Only the channel owner can shuffle the queue in this personal music channel.',
                    ephemeral: true
                });
            }

            // Check if there are songs in the queue
            const queue = await member.client.musicManager.getQueue(personalChannel.id);
            const pendingSongs = queue.filter(item => item.status === 'pending');

            if (pendingSongs.length < 2) {
                const embed = new EmbedBuilder()
                    .setColor(0xffff00)
                    .setTitle('🔀 Nothing to Shuffle')
                    .setDescription('You need at least 2 songs in the queue to shuffle.')
                    .addFields({
                        name: '💡 Tip',
                        value: 'Add more songs to your queue using `!play <song>` and then try shuffling again.',
                        inline: false
                    })
                    .setTimestamp();

                return replyFunction({
                    embeds: [embed]
                });
            }

            // Update channel activity
            await PersonalChannel.updateActivity(personalChannel.id);

            // Shuffle queue using MusicManager
            const result = await member.client.musicManager.shuffleQueue(personalChannel.id);

            if (result.success) {
                const embed = new EmbedBuilder()
                    .setColor(0x00ff00)
                    .setTitle('🔀 Queue Shuffled')
                    .setDescription(result.message)
                    .addFields(
                        {
                            name: '🎵 Queue Info',
                            value: `**Songs shuffled:** ${pendingSongs.length}\n**Total in queue:** ${queue.length}`,
                            inline: true
                        },
                        {
                            name: '👤 Shuffled by',
                            value: member.displayName || member.user.username,
                            inline: true
                        },
                        {
                            name: '🎮 What\'s Next?',
                            value: [
                                '`!queue` - View shuffled queue',
                                '`!play <song>` - Add more songs',
                                '`!skip` - Skip to next song',
                                '`!shuffle` - Shuffle again'
                            ].join('\n'),
                            inline: false
                        }
                    )
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('shuffle', member.user.id, member.guild.id, true);

            } else {
                const embed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Shuffle Failed')
                    .setDescription(result.message)
                    .addFields({
                        name: '🔍 Possible Issues',
                        value: [
                            '• Queue might be empty',
                            '• Database connection issue',
                            '• Try adding more songs first'
                        ].join('\n'),
                        inline: false
                    })
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('shuffle', member.user.id, member.guild.id, false, new Error(result.message));
            }

        } catch (error) {
            logger.error('Error in shuffle command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while shuffling the queue. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('shuffle', member.user.id, member.guild.id, false, error);
        }
    }
};