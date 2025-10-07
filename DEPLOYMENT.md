# Deployment Guide

This guide covers production deployment of the Discord Music Bot with personal channel creation system.

## 🚀 Quick Production Setup

### 1. Environment Preparation

**System Requirements:**
- Ubuntu 20.04+ or similar Linux distribution
- 4GB RAM minimum (8GB recommended for high-traffic servers)
- 20GB storage minimum
- Node.js 18+, PostgreSQL 13+, Redis 6+, Docker & Docker Compose

**Install Dependencies:**
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Install FFmpeg
sudo apt install ffmpeg -y
```

### 2. Application Setup

```bash
# Clone repository
git clone https://github.com/yourusername/discord-music-bot.git
cd discord-music-bot

# Set up environment
cp .env.example .env

# Edit configuration (see Environment Variables section)
nano .env
```

### 3. Docker Deployment (Recommended)

```bash
# Start all services
docker-compose up -d

# Check status
docker-compose ps

# View logs
docker-compose logs -f bot

# Scale bot instances (for high load)
docker-compose up -d --scale bot=3
```

### 4. Manual Deployment

If not using Docker:

```bash
# Install dependencies
npm install --only=production

# Set up database
createdb discord_music_bot
npm run migrate

# Start Redis
sudo systemctl start redis-server

# Start application with PM2
npm install -g pm2
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

## ⚙️ Environment Variables

### Required Variables

```env
# Discord Configuration
DISCORD_TOKEN=your_bot_token_here
DISCORD_CLIENT_ID=your_client_id
DISCORD_CLIENT_SECRET=your_client_secret

# Database Configuration  
DATABASE_URL=postgresql://username:password@localhost:5432/discord_music_bot
REDIS_URL=redis://localhost:6379

# Spotify Integration
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret
```

### Optional Variables

```env
# Performance Settings
MAX_CHANNELS_PER_SERVER=50
CHANNEL_INACTIVE_TIMEOUT=900000
SHARD_COUNT=auto
NODE_ENV=production

# Audio Settings
DEFAULT_VOLUME=50
AUDIO_BITRATE=128000
MAX_QUEUE_SIZE=100

# Monitoring
LOG_LEVEL=info
SENTRY_DSN=your_sentry_dsn
ENABLE_METRICS=true
```

## 🔧 Discord Bot Setup

### 1. Create Discord Application

1. Visit [Discord Developer Portal](https://discord.com/developers/applications)
2. Click "New Application" and name your bot
3. Go to "Bot" section and create a bot
4. Copy the token and add to `DISCORD_TOKEN`
5. Enable required intents:
   - Server Members Intent
   - Message Content Intent

### 2. Bot Permissions

Required bot permissions:
- Manage Channels
- Connect
- Speak  
- Use Voice Activity
- Send Messages
- Embed Links
- Manage Messages
- Read Message History
- Move Members

Permission integer: `379674329152`

### 3. Invite Bot to Server

Use this URL template:
```
https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=379674329152&scope=bot%20applications.commands
```

## 🗄️ Database Setup

### PostgreSQL Configuration

**Create Database:**
```sql
CREATE DATABASE discord_music_bot;
CREATE USER botuser WITH ENCRYPTED PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE discord_music_bot TO botuser;
```

**Optimize PostgreSQL:**
```sql
-- /etc/postgresql/13/main/postgresql.conf
shared_preload_libraries = 'pg_stat_statements'
max_connections = 100
shared_buffers = 256MB
effective_cache_size = 1GB
maintenance_work_mem = 64MB
checkpoint_completion_target = 0.9
wal_buffers = 16MB
default_statistics_target = 100
random_page_cost = 1.1
effective_io_concurrency = 200
work_mem = 4MB
min_wal_size = 1GB
max_wal_size = 4GB
```

### Redis Configuration

**Optimize Redis:**
```conf
# /etc/redis/redis.conf
maxmemory 512mb
maxmemory-policy allkeys-lru
save 900 1
save 300 10
save 60 10000
appendonly yes
appendfsync everysec
```

## 🚀 Process Management

### Using PM2

Create `ecosystem.config.js`:
```javascript
module.exports = {
  apps: [{
    name: 'discord-music-bot',
    script: 'src/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production'
    },
    error_file: './logs/pm2-error.log',
    out_file: './logs/pm2-out.log',
    log_file: './logs/pm2-combined.log',
    time: true
  }]
};
```

**PM2 Commands:**
```bash
pm2 start ecosystem.config.js
pm2 status
pm2 logs
pm2 restart discord-music-bot
pm2 stop discord-music-bot
pm2 delete discord-music-bot
```

## 🔍 Monitoring Setup

### Health Checks

The bot provides health check endpoints:
- `GET /health` - Comprehensive status
- `GET /health/quick` - Quick check for load balancers

### Prometheus & Grafana

**Enable Metrics:**
```env
ENABLE_METRICS=true
METRICS_PORT=9090
```

**Access Monitoring:**
- Prometheus: `http://localhost:9090`
- Grafana: `http://localhost:3001` (admin/admin)

### Log Management

**Log Locations:**
- Application: `./logs/bot-YYYY-MM-DD.log`  
- Error logs: `./logs/error-YYYY-MM-DD.log`
- PM2 logs: `./logs/pm2-*.log`

**Log Rotation:**
```bash
# Setup logrotate
sudo nano /etc/logrotate.d/discord-music-bot

/path/to/bot/logs/*.log {
  daily
  missingok
  rotate 7
  compress
  delaycompress
  notifempty
  sharedscripts
  postrotate
    pm2 restart discord-music-bot
  endscript
}
```

## 🔒 Security Hardening

### System Security

```bash
# Update system regularly
sudo apt update && sudo apt upgrade -y

# Configure firewall
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22  # SSH
sudo ufw allow 80  # HTTP
sudo ufw allow 443 # HTTPS
sudo ufw enable

# Fail2ban for SSH protection
sudo apt install fail2ban -y
```

### Application Security

**Environment Protection:**
```bash
# Restrict .env file permissions
chmod 600 .env
chown root:root .env
```

**Docker Security:**
```yaml
# Use non-root user in container
user: "1001:1001"

# Read-only root filesystem
read_only: true

# Security options
security_opt:
  - no-new-privileges:true

# Resource limits
deploy:
  resources:
    limits:
      memory: 1G
      cpus: '0.5'
```

## 📈 Scaling

### Horizontal Scaling

**Multiple Bot Instances:**
```bash
# Scale with Docker Compose
docker-compose up -d --scale bot=3

# Or with PM2
pm2 scale discord-music-bot 3
```

**Sharding Configuration:**
```env
SHARD_COUNT=auto
SHARDS_PER_PROCESS=1
```

### Load Balancing

**Nginx Configuration:**
```nginx
upstream discord-bot {
    server 127.0.0.1:3000;
    server 127.0.0.1:3001;
    server 127.0.0.1:3002;
}

server {
    listen 80;
    server_name bot.yourdomain.com;
    
    location /health {
        proxy_pass http://discord-bot;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## 🔧 Maintenance

### Database Maintenance

```sql
-- Analyze database performance
ANALYZE;

-- Vacuum to reclaim space
VACUUM ANALYZE;

-- Check table sizes
SELECT schemaname,tablename,attname,n_distinct,correlation 
FROM pg_stats;

-- Monitor slow queries
SELECT query, mean_time, calls 
FROM pg_stat_statements 
ORDER BY mean_time DESC 
LIMIT 10;
```

### Regular Tasks

**Weekly Maintenance Script:**
```bash
#!/bin/bash
# maintenance.sh

# Update dependencies
npm audit fix

# Clean old logs
find ./logs -name "*.log" -mtime +7 -delete

# Database maintenance
docker-compose exec postgres psql -U botuser -d discord_music_bot -c "VACUUM ANALYZE;"

# Restart services
docker-compose restart bot

# Clean Docker images
docker system prune -f
```

### Backup Strategy

**Database Backups:**
```bash
#!/bin/bash
# backup.sh

DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/backup/discord-bot"

# Create backup directory
mkdir -p $BACKUP_DIR

# Database backup
pg_dump -h localhost -U botuser discord_music_bot > $BACKUP_DIR/db_backup_$DATE.sql

# Compress backup
gzip $BACKUP_DIR/db_backup_$DATE.sql

# Keep only last 7 days
find $BACKUP_DIR -name "*.gz" -mtime +7 -delete
```

## 🚨 Troubleshooting

### Common Issues

**Bot not starting:**
```bash
# Check logs
docker-compose logs bot
# or
pm2 logs discord-music-bot

# Check environment
env | grep DISCORD
```

**Database connection issues:**
```bash
# Test connection
pg_isready -h localhost -p 5432

# Check permissions
sudo -u postgres psql -c "\l"
```

**Memory issues:**
```bash
# Check memory usage
free -h
docker stats

# Restart with memory limit
docker-compose up -d --scale bot=1 --memory=1g
```

**Audio issues:**
```bash
# Check FFmpeg
ffmpeg -version

# Test audio extraction
ffmpeg -i "https://www.youtube.com/watch?v=dQw4w9WgXcQ" -f mp3 test.mp3
```

### Performance Optimization

**Database Tuning:**
- Enable connection pooling
- Optimize queries with EXPLAIN ANALYZE
- Regular VACUUM and ANALYZE
- Monitor slow queries

**Application Tuning:**
- Implement caching strategies
- Optimize audio buffer sizes
- Monitor memory leaks
- Use compression for responses

### Recovery Procedures

**Service Recovery:**
```bash
# Full restart
docker-compose down && docker-compose up -d

# Database recovery
docker-compose exec postgres pg_restore -U botuser -d discord_music_bot backup.sql

# Emergency maintenance mode
export MAINTENANCE_MODE=true
docker-compose restart bot
```

## 📞 Support

### Getting Help

1. Check logs first: `docker-compose logs bot`
2. Verify configuration: Environment variables, permissions
3. Test connectivity: Database, Redis, Discord API
4. Review resource usage: Memory, CPU, disk space

### Reporting Issues

Include in bug reports:
- Bot version and commit hash
- System information (OS, Node.js version)
- Error logs (sanitized of sensitive data)
- Steps to reproduce
- Expected vs actual behavior

---

**Production deployment checklist:**
- [ ] Environment variables configured
- [ ] Database created and migrated  
- [ ] Redis running and accessible
- [ ] Discord bot created and invited
- [ ] SSL certificate configured (if using web features)
- [ ] Monitoring and logging setup
- [ ] Backup strategy implemented  
- [ ] Security hardening applied
- [ ] Health checks verified