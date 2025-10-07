# Discord Music Bot with Personal Channels

A sophisticated Discord music bot that creates unlimited personal music channels for users, supporting multiple audio sources with ad-free Spotify playback, comprehensive admin controls, and enterprise-grade scalability.

## 🌟 Key Features

### 🎵 Personal Channel System
- **Instant Channel Creation**: `!pplay` command creates dedicated voice channels for each user
- **Unlimited Concurrent Channels**: Support for unlimited simultaneous personal music environments
- **Automatic Naming**: Channels named as "[Username]'s Music Channel" with sequential numbering
- **Permission Management**: Channel owners get full control with appropriate permissions
- **Auto-cleanup**: Channels automatically deleted after 15 minutes of inactivity

### 🎛️ Admin Panel (`!panel`)
- **Interactive Configuration**: Comprehensive GUI-based admin panel
- **Real-time Statistics**: Monitor channel usage, performance metrics, and user activity
- **Permission Management**: Configure admin roles, DJ roles, and user restrictions
- **Channel Settings**: Set timeouts, limits, categories, and naming formats
- **One-click Cleanup**: Bulk channel management and cleanup tools

### 🎶 Multi-Source Audio Support
- **YouTube**: Full search and playlist support
- **Spotify**: Ad-free playback with metadata integration
- **SoundCloud**: Direct track and playlist support
- **Direct URLs**: Support for various audio formats

### 🛠️ Enterprise Features
- **Horizontal Scaling**: Automatic sharding for large deployments
- **Database Persistence**: PostgreSQL with Redis caching
- **Monitoring & Logging**: Structured logging with performance metrics
- **Docker Support**: Containerized deployment with health checks
- **Error Recovery**: Comprehensive error handling with automatic reconnection

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- PostgreSQL 12+
- Redis 6+
- Discord Bot Token
- FFmpeg installed

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/discord-music-bot.git
   cd discord-music-bot
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Set up database**
   ```bash
   # Create PostgreSQL database
   createdb discord_music_bot
   
   # Run migrations
   npm run migrate
   ```

5. **Start the bot**
   ```bash
   # Development
   npm run dev
   
   # Production
   npm start
   ```

### Docker Deployment

```bash
# Copy environment file
cp .env.example .env

# Start all services
docker-compose up -d

# View logs
docker-compose logs -f bot
```

## 📚 Commands

### User Commands
- `!pplay [song]` - Create personal channel and optionally start playing
- `!play <song>` - Add song to queue (in personal channel)
- `!skip` - Skip current song
- `!queue` - Show current queue
- `!volume <1-100>` - Adjust volume
- `!pause` - Pause/resume playback
- `!loop [off|song|queue]` - Set loop mode
- `!shuffle` - Shuffle queue
- `!nowplaying` - Show current song info

### Admin Commands
- `!panel` - Open admin configuration panel
- `!cleanup` - Clean up expired channels
- `!setprefix <prefix>` - Change command prefix
- `!addrole admin @role` - Add admin role
- `!addrole dj @role` - Add DJ role
- `!blacklist @user` - Blacklist user
- `!stats` - Show bot statistics

## 🏗️ Architecture

### Core Components

#### Channel Manager
- Handles personal channel creation with semaphore-based concurrency control
- Manages channel permissions and lifecycle
- Implements automatic cleanup and resource monitoring

#### Music Manager  
- Multi-source audio streaming with queue management
- Voice connection handling with error recovery
- Support for loop modes, volume control, and playback state

#### Permission Manager
- Role-based access control system
- Guild-specific configuration management
- User blacklisting and channel restrictions

#### Database Layer
- PostgreSQL for persistent data storage
- Redis for caching and session management  
- Optimized queries with proper indexing

### Database Schema

```sql
-- Personal channels with metadata
CREATE TABLE personal_channels (
    id UUID PRIMARY KEY,
    discord_channel_id BIGINT UNIQUE NOT NULL,
    guild_id BIGINT NOT NULL,
    owner_id BIGINT NOT NULL,
    channel_name VARCHAR(100) NOT NULL,
    status channel_status DEFAULT 'active',
    auto_delete_at TIMESTAMP WITH TIME ZONE,
    current_volume INTEGER DEFAULT 50,
    loop_mode VARCHAR(10) DEFAULT 'off'
);

-- Music queue with source tracking
CREATE TABLE music_queue (
    id UUID PRIMARY KEY,
    channel_id UUID NOT NULL,
    user_id BIGINT NOT NULL,
    position INTEGER NOT NULL,
    title VARCHAR(200) NOT NULL,
    url TEXT NOT NULL,
    source audio_source NOT NULL,
    status queue_item_status DEFAULT 'pending'
);
```

## ⚙️ Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `DISCORD_TOKEN` | Discord bot token | Required |
| `DATABASE_URL` | PostgreSQL connection string | Required |
| `REDIS_URL` | Redis connection string | Required |
| `MAX_CHANNELS_PER_SERVER` | Global channel limit | 50 |
| `CHANNEL_INACTIVE_TIMEOUT` | Auto-delete timeout (ms) | 900000 |
| `DEFAULT_VOLUME` | Default audio volume | 50 |
| `LOG_LEVEL` | Logging verbosity | info |

### Guild Settings (via `!panel`)
- **Prefix**: Custom command prefix per server
- **Channel Limits**: Max channels per user
- **Timeout**: Auto-delete duration
- **Category**: Default category for channels
- **Naming Format**: Channel name template

## 🔧 Development

### Project Structure
```
src/
├── commands/           # Discord commands
├── events/            # Discord event handlers  
├── managers/          # Core business logic
├── database/          # Database models and migrations
├── utils/             # Utility functions
├── web/               # Web dashboard (optional)
└── index.js           # Main entry point
```

### Adding Commands
```javascript
export default {
    data: new SlashCommandBuilder()
        .setName('example')
        .setDescription('Example command'),
    
    async execute(interaction) {
        await interaction.reply('Hello!');
    }
};
```

### Running Tests
```bash
npm test
```

### Code Quality
```bash
# Linting
npm run lint
npm run lint:fix

# Formatting  
npm run format
```

## 📊 Monitoring

### Health Checks
- `GET /health` - Comprehensive health status
- `GET /health/quick` - Quick health check for load balancers

### Metrics
- Channel creation/deletion rates
- Audio playback statistics  
- Memory and CPU usage
- Database query performance
- Error rates and types

### Logging
- Structured JSON logging with Winston
- Daily log rotation
- Performance metrics tracking
- Error context capture

## 🔄 Scaling

### Horizontal Scaling
- Automatic Discord sharding at 2,500+ guilds
- Redis for cross-shard state management
- Load balancer support with health checks

### Performance Optimization
- Connection pooling for database
- Audio buffer management (5-10 seconds)
- Streaming vs downloading for large files
- Memory usage monitoring and limits

### Resource Management
- Hard limits: 50 channels per bot instance
- Memory monitoring with cleanup triggers
- Voice connection pooling
- Automatic reconnection with exponential backoff

## 🛡️ Security

### Permissions
- Role-based access control
- Guild-specific admin configuration
- User blacklisting system
- Channel-specific restrictions

### Data Protection
- Environment variable secrets
- SQL injection prevention  
- Rate limiting implementation
- Audit logging

## 🚨 Error Handling

### Automatic Recovery
- Voice connection reconnection
- Database connection recovery
- Fallback audio sources
- Circuit breaker patterns

### Graceful Degradation
- Fallback when external APIs fail
- Continued operation with reduced functionality
- User notification for unrecoverable errors

## 📖 API Integration

### Spotify Integration
```javascript
// Ad-free playback using metadata + YouTube extraction
const spotifyApi = new SpotifyWebApi({
    clientId: process.env.SPOTIFY_CLIENT_ID,
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET
});

// Get track metadata from Spotify
const trackData = await spotifyApi.getTrack(trackId);

// Extract audio from YouTube to bypass ads
const audioUrl = await extractAudioFromYouTube(trackData.name, trackData.artists[0].name);
```

### YouTube Integration
```javascript
import ytdl from 'ytdl-core';
import ytSearch from 'yt-search';

// Search and stream
const searchResults = await ytSearch(query);
const audioStream = ytdl(searchResults.videos[0].url, {
    filter: 'audioonly',
    quality: 'highestaudio'
});
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

### Code Style
- ES6+ JavaScript with modules
- Comprehensive error handling
- JSDoc comments for functions
- Consistent naming conventions

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

### Common Issues

**Bot not responding to commands:**
- Check bot permissions in Discord
- Verify environment variables
- Check database connectivity

**Audio not playing:**
- Ensure FFmpeg is installed
- Check voice channel permissions
- Verify audio source availability

**High memory usage:**
- Reduce concurrent channels
- Check for memory leaks in logs
- Adjust audio buffer settings

### Getting Help
- Create an issue on GitHub
- Check existing documentation
- Review error logs for context

## 📈 Roadmap

### Planned Features
- [ ] Web dashboard for guild management
- [ ] Playlist import/export functionality
- [ ] Advanced audio filters and effects  
- [ ] Multi-language support
- [ ] Mobile app companion
- [ ] Voice commands integration

### Performance Improvements
- [ ] Lavalink integration for distributed audio
- [ ] Improved caching strategies
- [ ] Database query optimization
- [ ] Resource usage analytics

---

**Made with ❤️ for Discord music lovers**

For more information, visit our [documentation](https://docs.example.com) or join our [Discord server](https://discord.gg/example).