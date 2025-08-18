class YouTubeTimestampPlayer {
    constructor() {
        this.player = null;
        this.videoId = null;
        this.timestamps = [];
        this.apiKey = null;
        this.isPlaying = false;
        this.timeUpdateInterval = null;
        this.currentVideoTitle = '';
        this.currentVideoUrl = '';
        this.bookmarkManager = new BookmarkManager();
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadYouTubeAPI();
        this.initTheme();
        this.updateBookmarkControls();
    }

    bindEvents() {
        document.getElementById('load-video').addEventListener('click', () => this.loadVideo());
        document.getElementById('youtube-url').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.loadVideo();
        });
        document.getElementById('theme-toggle').addEventListener('click', () => this.toggleTheme());
        document.getElementById('play-pause-btn').addEventListener('click', () => this.togglePlayPause());
        
        // Bookmark controls
        document.getElementById('save-bookmarks').addEventListener('click', () => this.showSaveBookmarkDialog());
        document.getElementById('share-bookmarks').addEventListener('click', () => this.shareBookmarks());
        document.getElementById('view-saved').addEventListener('click', () => this.showSavedBookmarksModal());
        document.getElementById('create-collection-btn').addEventListener('click', () => this.showCreateCollectionDialog());
        
        // Modal controls
        document.getElementById('close-modal').addEventListener('click', () => this.closeModal());
        
        // Collection choice radio buttons
        document.addEventListener('change', (e) => {
            if (e.target.name === 'collection-choice') {
                this.toggleCollectionInputs(e.target.value);
                // Remember user's preference
                localStorage.setItem('bookmark-collection-choice', e.target.value);
            }
        });
        
        // Save to collection controls
        document.getElementById('save-to-selected-collection').addEventListener('click', () => this.saveToSelectedCollection());
        document.getElementById('cancel-save').addEventListener('click', () => this.closeModal());
        
        // Create collection controls
        document.getElementById('create-new-collection').addEventListener('click', () => this.createNewCollection());
        document.getElementById('cancel-create').addEventListener('click', () => this.closeModal());
        
        // Close modal on outside click
        document.getElementById('bookmark-modal').addEventListener('click', (e) => {
            if (e.target.id === 'bookmark-modal') this.closeModal();
        });
    }

    initTheme() {
        const savedTheme = localStorage.getItem('youtube-player-theme');
        if (savedTheme === 'dark') {
            document.body.classList.add('dark-theme');
            this.updateThemeIcon();
        }
    }

    toggleTheme() {
        document.body.classList.toggle('dark-theme');
        const isDark = document.body.classList.contains('dark-theme');
        localStorage.setItem('youtube-player-theme', isDark ? 'dark' : 'light');
        this.updateThemeIcon();
    }

    updateThemeIcon() {
        const themeIcon = document.querySelector('.theme-icon');
        const isDark = document.body.classList.contains('dark-theme');
        themeIcon.textContent = isDark ? '☀️' : '🌙';
    }

    loadYouTubeAPI() {
        window.onYouTubeIframeAPIReady = () => {
            console.log('YouTube API ready');
        };
    }

    extractVideoId(url) {
        // Handle various YouTube URL formats
        const patterns = [
            // youtu.be/VIDEO_ID or youtu.be/VIDEO_ID?params
            /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
            // youtube.com/watch?v=VIDEO_ID
            /(?:youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/,
            // youtube.com/embed/VIDEO_ID
            /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
            // youtube.com/v/VIDEO_ID
            /(?:youtube\.com\/v\/)([a-zA-Z0-9_-]{11})/,
            // General fallback pattern
            /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/
        ];
        
        for (const pattern of patterns) {
            const match = url.match(pattern);
            if (match && match[1]) {
                return match[1];
            }
        }
        
        return null;
    }

    createTimestampUrl(videoId, seconds, originalUrl = null) {
        // If we have the original URL, try to preserve its format
        if (originalUrl) {
            if (originalUrl.includes('youtu.be/')) {
                // For youtu.be links, create the proper format with timestamp
                // Remove existing parameters and add timestamp
                return `https://youtu.be/${videoId}?t=${seconds}`;
            } else if (originalUrl.includes('youtube.com')) {
                // For youtube.com links, use the standard format
                return `https://www.youtube.com/watch?v=${videoId}&t=${seconds}`;
            }
        }
        
        // Default fallback to youtube.com format (most compatible)
        return `https://www.youtube.com/watch?v=${videoId}&t=${seconds}`;
    }

    cleanYouTubeUrl(url) {
        // Remove tracking parameters like 'si' but preserve essential ones
        const videoId = this.extractVideoId(url);
        if (!videoId) return url;
        
        if (url.includes('youtu.be/')) {
            return `https://youtu.be/${videoId}`;
        } else {
            return `https://www.youtube.com/watch?v=${videoId}`;
        }
    }

    async loadVideo() {
        const url = document.getElementById('youtube-url').value.trim();
        this.apiKey = document.getElementById('api-key').value.trim();
        
        if (!url) {
            this.showError('Please enter a YouTube URL');
            return;
        }

        this.videoId = this.extractVideoId(url);
        if (!this.videoId) {
            this.showError('Invalid YouTube URL');
            return;
        }
        
        this.currentVideoUrl = this.cleanYouTubeUrl(url);

        try {
            this.cleanup(); // Clean up previous video
            this.showLoadingMessage();
            await this.createPlayer();
            await this.fetchVideoData();
            this.showVideoContainer();
        } catch (error) {
            this.showError('Error loading video: ' + error.message);
        }
    }

    createPlayer() {
        return new Promise((resolve, reject) => {
            try {
                // Clear the player container
                const playerContainer = document.getElementById('player');
                if (playerContainer) {
                    playerContainer.innerHTML = '';
                }
                
                this.player = new YT.Player('player', {
                    height: '450',
                    width: '800',
                    videoId: this.videoId,
                    playerVars: {
                        'playsinline': 1,
                        'rel': 0,
                        'modestbranding': 1
                    },
                    events: {
                        'onReady': () => {
                            console.log('Player ready for video:', this.videoId);
                            this.setupVideoControls();
                            resolve();
                        },
                        'onStateChange': (event) => this.onPlayerStateChange(event),
                        'onError': (event) => {
                            console.error('YouTube player error:', event.data);
                            this.showError('YouTube player error: ' + event.data);
                            reject(new Error('YouTube player error: ' + event.data));
                        }
                    }
                });
            } catch (error) {
                console.error('Error creating player:', error);
                reject(error);
            }
        });
    }

    setupVideoControls() {
        document.getElementById('video-controls').style.display = 'flex';
        this.updateVideoInfo();
        this.startTimeUpdater();
    }

    onPlayerStateChange(event) {
        const state = event.data;
        this.isPlaying = (state === YT.PlayerState.PLAYING);
        this.updatePlayPauseButton();
        
        if (state === YT.PlayerState.ENDED) {
            this.isPlaying = false;
            this.updatePlayPauseButton();
        }
    }

    togglePlayPause() {
        if (!this.player) return;
        
        if (this.isPlaying) {
            this.player.pauseVideo();
        } else {
            this.player.playVideo();
        }
    }

    updatePlayPauseButton() {
        const playIcon = document.querySelector('.play-icon');
        playIcon.textContent = this.isPlaying ? '⏸️' : '▶️';
    }

    startTimeUpdater() {
        if (this.timeUpdateInterval) {
            clearInterval(this.timeUpdateInterval);
        }
        
        this.timeUpdateInterval = setInterval(() => {
            this.updateVideoInfo();
        }, 1000);
    }

    updateVideoInfo() {
        if (!this.player || !this.player.getCurrentTime) return;
        
        try {
            const currentTime = this.player.getCurrentTime();
            const duration = this.player.getDuration();
            
            document.getElementById('current-time').textContent = this.formatSecondsToTime(Math.floor(currentTime));
            document.getElementById('total-time').textContent = this.formatSecondsToTime(Math.floor(duration));
        } catch (error) {
            // Player might not be ready yet
        }
    }

    async fetchVideoData() {
        this.timestamps = [];
        
        try {
            if (this.apiKey) {
                // Try to fetch from YouTube API first
                await this.fetchFromYouTubeAPI();
            } else {
                // Fallback to alternative methods
                await this.fetchFromAlternativeSources();
            }
        } catch (error) {
            console.log('Error fetching video data:', error);
            await this.fetchFromAlternativeSources();
        }
        
        this.renderTimestamps();
    }

    async fetchFromYouTubeAPI() {
        const apiUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${this.videoId}&key=${this.apiKey}`;
        
        const response = await fetch(apiUrl);
        const data = await response.json();
        
        if (data.error) {
            throw new Error(data.error.message);
        }
        
        if (data.items && data.items.length > 0) {
            const description = data.items[0].snippet.description;
            this.currentVideoTitle = data.items[0].snippet.title;
            this.timestamps = this.extractTimestampsFromText(description);
        }
    }

    async fetchFromAlternativeSources() {
        // Try to extract from video page HTML (CORS limitations apply)
        try {
            // This is a fallback method using a CORS proxy or alternative approach
            const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${this.videoId}`)}`;
            const response = await fetch(proxyUrl);
            const data = await response.json();
            
            if (data.contents) {
                // Extract description from HTML
                const description = this.extractDescriptionFromHTML(data.contents);
                this.timestamps = this.extractTimestampsFromText(description);
            }
        } catch (error) {
            console.log('Alternative fetch failed:', error);
            // If all else fails, try to extract from URL parameters or show empty state
            this.timestamps = [];
        }
    }

    extractDescriptionFromHTML(html) {
        // Extract description from YouTube page HTML
        try {
            const descriptionMatch = html.match(/"description":\{"simpleText":"([^"]+)"/);
            if (descriptionMatch) {
                return decodeURIComponent(descriptionMatch[1].replace(/\\u[\dA-F]{4}/gi, 
                    match => String.fromCharCode(parseInt(match.replace(/\\u/g, ''), 16))));
            }
            
            // Alternative pattern
            const altMatch = html.match(/"shortDescription":"([^"]+)"/);
            if (altMatch) {
                return altMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
            }
        } catch (error) {
            console.log('Error extracting description:', error);
        }
        return '';
    }

    extractTimestampsFromText(text) {
        if (!text) return [];
        
        const timestamps = [];
        const lines = text.split('\n');
        
        // Common timestamp patterns
        const patterns = [
            // 0:00 Description or (0:00) Description
            /^[\(\[]?(\d{1,2}:\d{2}(?::\d{2})?)[\)\]]?\s*[-–—]?\s*(.+)$/,
            // 00:00 Description
            /^(\d{2}:\d{2}(?::\d{2})?)\s*[-–—]?\s*(.+)$/,
            // Description - 0:00
            /^(.+?)\s*[-–—]\s*(\d{1,2}:\d{2}(?::\d{2})?)$/,
            // Description (0:00)
            /^(.+?)\s*[\(\[](\d{1,2}:\d{2}(?::\d{2})?)[\)\]]$/
        ];
        
        lines.forEach(line => {
            line = line.trim();
            if (!line) return;
            
            for (const pattern of patterns) {
                const match = line.match(pattern);
                if (match) {
                    let timeStr, label;
                    
                    // Determine which group is time and which is label
                    if (match[1].match(/^\d{1,2}:\d{2}/)) {
                        timeStr = match[1];
                        label = match[2];
                    } else {
                        timeStr = match[2];
                        label = match[1];
                    }
                    
                    if (timeStr && label) {
                        const seconds = this.parseTimeToSeconds(timeStr);
                        timestamps.push({
                            time: timeStr,
                            label: label.trim(),
                            seconds: seconds
                        });
                        break;
                    }
                }
            }
        });
        
        // Sort by time
        return timestamps.sort((a, b) => a.seconds - b.seconds);
    }

    parseTimeToSeconds(timeStr) {
        if (typeof timeStr === 'number') return timeStr;
        
        const parts = timeStr.split(':').reverse();
        let seconds = 0;
        
        for (let i = 0; i < parts.length; i++) {
            seconds += parseInt(parts[i]) * Math.pow(60, i);
        }
        
        return seconds;
    }

    formatSecondsToTime(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        
        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }

    renderTimestamps() {
        const container = document.getElementById('timestamps-list');
        const loadingMessage = document.getElementById('loading-message');
        
        console.log('Rendering timestamps:', this.timestamps);
        
        loadingMessage.style.display = 'none';
        container.innerHTML = '';

        if (!this.timestamps || this.timestamps.length === 0) {
            container.innerHTML = `
                <div class="no-timestamps">
                    <p>📝 No timestamps available</p>
                    <p>This video might not have timestamp markers in its description.</p>
                </div>
            `;
            this.updateBookmarkControls();
            return;
        }

        // Add timestamp count
        const countDiv = document.createElement('div');
        countDiv.className = 'timestamp-count';
        const countText = this.timestamps.length === 1 ? 'timestamp' : 'timestamps';
        countDiv.textContent = `${this.timestamps.length} ${countText} loaded`;
        container.appendChild(countDiv);

        this.timestamps.forEach((timestamp, index) => {
            const item = document.createElement('div');
            item.className = 'timestamp-item';
            item.innerHTML = `
                <div class="timestamp-content">
                    <span class="timestamp-time">${timestamp.time || '0:00'}</span>
                    <span class="timestamp-label">${this.escapeHtml(timestamp.label || 'Untitled')}</span>
                </div>
                <div class="timestamp-actions">
                    <button class="timestamp-action-btn" onclick="app.bookmarkSingleTimestamp(${index})" title="Bookmark this timestamp">
                        🔖
                    </button>
                </div>
            `;
            
            item.querySelector('.timestamp-content').addEventListener('click', () => {
                this.seekToTimestamp(timestamp.seconds || 0);
            });
            
            container.appendChild(item);
        });
        
        this.updateBookmarkControls();
    }

    seekToTimestamp(seconds) {
        if (this.player && this.player.seekTo) {
            this.player.seekTo(seconds, true);
            this.player.playVideo();
        }
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    showLoadingMessage() {
        document.getElementById('loading-message').style.display = 'block';
        document.getElementById('main-content').style.display = 'grid';
    }

    showVideoContainer() {
        document.getElementById('main-content').style.display = 'grid';
        this.updateBookmarkControls();
    }

    updateBookmarkControls() {
        const saveBtn = document.getElementById('save-bookmarks');
        const shareBtn = document.getElementById('share-bookmarks');
        const viewBtn = document.getElementById('view-saved');
        
        // Save and Share buttons are only enabled when we have timestamps
        const hasTimestamps = this.timestamps && this.timestamps.length > 0;
        
        if (saveBtn) {
            saveBtn.disabled = !hasTimestamps;
            saveBtn.title = hasTimestamps ? 'Save Current Timestamps' : 'Load a video with timestamps first';
        }
        
        if (shareBtn) {
            shareBtn.disabled = !hasTimestamps;
            shareBtn.title = hasTimestamps ? 'Share Current Timestamps' : 'Load a video with timestamps first';
        }
        
        // View button is always enabled
        if (viewBtn) {
            viewBtn.disabled = false;
            viewBtn.title = 'View All Saved Bookmarks';
        }
    }

    cleanup() {
        if (this.timeUpdateInterval) {
            clearInterval(this.timeUpdateInterval);
            this.timeUpdateInterval = null;
        }
        
        // Destroy existing player if it exists
        if (this.player && typeof this.player.destroy === 'function') {
            try {
                this.player.destroy();
            } catch (error) {
                console.log('Error destroying player:', error);
            }
        }
        this.player = null;
        
        // Hide video controls
        const videoControls = document.getElementById('video-controls');
        if (videoControls) {
            videoControls.style.display = 'none';
        }
    }

    showError(message) {
        this.removeMessages();
        const error = document.createElement('div');
        error.className = 'error';
        error.textContent = message;
        document.querySelector('.input-section').appendChild(error);
        
        setTimeout(() => error.remove(), 5000);
    }

    showSuccess(message) {
        this.removeMessages();
        const success = document.createElement('div');
        success.style.cssText = 'background: #d4edda; color: #155724; padding: 15px; border-radius: 8px; margin: 10px 0; border-left: 4px solid #28a745;';
        success.textContent = message;
        document.querySelector('.input-section').appendChild(success);
        
        setTimeout(() => success.remove(), 3000);
    }

    removeMessages() {
        document.querySelectorAll('.error').forEach(el => el.remove());
        document.querySelectorAll('[style*="background: #d4edda"]').forEach(el => el.remove());
    }

    // Bookmark Management Methods
    showSaveBookmarkDialog() {
        if (this.timestamps.length === 0) {
            this.showError('No timestamps available to save');
            return;
        }
        
        document.getElementById('modal-title').textContent = '💾 Save Timestamp Collection';
        document.getElementById('bookmark-actions').style.display = 'block';
        document.getElementById('saved-bookmarks-list').style.display = 'none';
        document.getElementById('bookmark-name').value = this.currentVideoTitle || 'My Bookmark Collection';
        document.getElementById('bookmark-modal').style.display = 'flex';
    }

    saveBookmarkCollection() {
        const name = document.getElementById('bookmark-name').value.trim();
        if (!name) {
            this.showError('Please enter a collection name');
            return;
        }

        const bookmarkData = {
            name: name,
            videoId: this.videoId,
            videoUrl: this.currentVideoUrl,
            videoTitle: this.currentVideoTitle,
            timestamps: this.timestamps,
            createdAt: new Date().toISOString()
        };

        this.bookmarkManager.saveBookmark(bookmarkData);
        this.closeModal();
        this.showSuccess('Bookmark collection saved successfully!');
    }

    cancelBookmarkSave() {
        this.closeModal();
    }

    bookmarkSingleTimestamp(index) {
        const timestamp = this.timestamps[index];
        if (!timestamp) {
            this.showError('Timestamp not found');
            return;
        }

        // Store the specific timestamp being bookmarked
        this.currentBookmarkTimestamp = timestamp;
        this.isBookmarkingSingleTimestamp = true;
        
        // Show the save dialog for this specific timestamp
        this.showSaveBookmarkDialog();
    }

    async shareBookmarks() {
        if (this.timestamps.length === 0) {
            this.showError('No timestamps available to share');
            return;
        }

        const shareData = {
            videoUrl: this.currentVideoUrl,
            videoTitle: this.currentVideoTitle,
            timestamps: this.timestamps
        };

        const shareText = this.generateShareText(shareData);
        
        if (navigator.share) {
            try {
                await navigator.share({
                    title: `Timestamps for: ${this.currentVideoTitle}`,
                    text: shareText,
                    url: this.currentVideoUrl
                });
            } catch (error) {
                if (error.name !== 'AbortError') {
                    this.fallbackShare(shareText);
                }
            }
        } else {
            this.fallbackShare(shareText);
        }
    }

    generateShareText(data) {
        let text = `🎬 ${data.videoTitle || 'YouTube Video'}\n\n📍 Timestamps:\n`;
        const videoId = this.extractVideoId(data.videoUrl);
        
        console.log('Generating share text for:', {
            videoUrl: data.videoUrl,
            videoId: videoId,
            timestampCount: data.timestamps.length
        });
        
        data.timestamps.forEach(ts => {
            // Create proper YouTube timestamp URL preserving original format
            const timestampUrl = this.createTimestampUrl(videoId, ts.seconds, data.videoUrl);
            console.log(`Generated timestamp URL: ${timestampUrl} for ${ts.time}`);
            text += `${ts.time} - ${ts.label}\n${timestampUrl}\n\n`;
        });
        return text;
    }

    fallbackShare(text) {
        navigator.clipboard.writeText(text).then(() => {
            this.showSuccess('Timestamps copied to clipboard!');
        }).catch(() => {
            // Create a temporary textarea for older browsers
            const textarea = document.createElement('textarea');
            textarea.value = text;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            this.showSuccess('Timestamps copied to clipboard!');
        });
    }

    showSavedBookmarksModal() {
        document.getElementById('modal-title').textContent = '📚 My Collections & Bookmarks';
        
        // Hide all action sections
        document.getElementById('save-to-collection').style.display = 'none';
        document.getElementById('create-collection').style.display = 'none';
        
        // Show bookmarks list
        document.getElementById('saved-bookmarks-list').style.display = 'block';
        
        this.renderSavedBookmarks();
        document.getElementById('bookmark-modal').style.display = 'flex';
    }

    renderSavedBookmarks() {
        const container = document.getElementById('saved-bookmarks-list');
        const collections = this.bookmarkManager.getAllCollections();
        const legacyBookmarks = this.bookmarkManager.getAllBookmarks();
        
        container.innerHTML = '';
        
        // Show collections first
        if (collections.length > 0) {
            collections.forEach((collection, collectionIndex) => {
                const collectionDiv = document.createElement('div');
                collectionDiv.className = 'saved-bookmark-item';
                
                const createdDate = new Date(collection.createdAt).toLocaleDateString();
                const totalBookmarks = collection.bookmarks.length;
                
                collectionDiv.innerHTML = `
                    <div class="collection-header">
                        <div class="collection-info">
                            <div class="collection-name">📁 ${this.escapeHtml(collection.name)}</div>
                            ${collection.description ? `<div class="collection-description">${this.escapeHtml(collection.description)}</div>` : ''}
                        </div>
                        <div class="collection-stats">
                            ${totalBookmarks} bookmark${totalBookmarks !== 1 ? 's' : ''}<br>
                            Created: ${createdDate}
                        </div>
                    </div>
                    <div class="bookmark-item-actions">
                        <button class="bookmark-item-btn load-btn" onclick="app.expandCollection('${collection.id}')" title="View collection contents">
                            📂 View
                        </button>
                        <button class="bookmark-item-btn share-btn" onclick="app.shareCollection('${collection.id}')" title="Share entire collection">
                            📤 Share
                        </button>
                        <button class="bookmark-item-btn delete-btn" onclick="app.deleteCollection('${collection.id}')" title="Delete collection">
                            🗑️ Delete
                        </button>
                    </div>
                `;
                
                container.appendChild(collectionDiv);
            });
        }
        
        // Show legacy bookmarks if any exist
        if (legacyBookmarks.length > 0) {
            const legacyHeader = document.createElement('div');
            legacyHeader.innerHTML = '<h4 style="margin: 20px 0 10px 0; color: var(--text-muted);">📜 Legacy Bookmarks</h4>';
            container.appendChild(legacyHeader);
            
            legacyBookmarks.forEach((bookmark, index) => {
                const item = document.createElement('div');
                item.className = 'saved-bookmark-item';
                
                const createdDate = new Date(bookmark.createdAt).toLocaleDateString();
                const timestampCount = bookmark.timestamps.length;
                
                item.innerHTML = `
                    <div class="bookmark-item-header">
                        <span class="bookmark-name">${this.escapeHtml(bookmark.name)}</span>
                        <span class="bookmark-date">${createdDate}</span>
                    </div>
                    <div class="bookmark-video-info">
                        📹 ${this.escapeHtml(bookmark.videoTitle || 'YouTube Video')} • ${timestampCount} timestamp${timestampCount !== 1 ? 's' : ''}
                    </div>
                    <div class="bookmark-item-actions">
                        <button class="bookmark-item-btn load-btn" onclick="app.loadLegacyBookmark(${index})">
                            Load
                        </button>
                        <button class="bookmark-item-btn share-btn" onclick="app.shareBookmark(${index})">
                            Share
                        </button>
                        <button class="bookmark-item-btn delete-btn" onclick="app.deleteBookmark(${index})">
                            Delete
                        </button>
                    </div>
                `;
                
                container.appendChild(item);
            });
        }
        
        // Show empty state if no bookmarks or collections
        if (collections.length === 0 && legacyBookmarks.length === 0) {
            container.innerHTML = `
                <div class="empty-bookmarks">
                    <p>📝 No saved bookmarks yet</p>
                    <p>Create collections and save timestamp bookmarks to organize your videos!</p>
                    <button class="bookmark-btn" onclick="app.showCreateCollectionDialog()" style="margin-top: 15px;">
                        📁 Create Your First Collection
                    </button>
                </div>
            `;
        }
    }

    async loadBookmark(index) {
        const bookmark = this.bookmarkManager.getAllBookmarks()[index];
        if (!bookmark) {
            this.showError('Bookmark not found');
            return;
        }

        try {
            console.log('Loading bookmark:', bookmark);
            
            // Close modal first
            this.closeModal();
            
            // Set the video URL in the input
            document.getElementById('youtube-url').value = bookmark.videoUrl;
            
            // Extract video ID and set current video data
            this.videoId = this.extractVideoId(bookmark.videoUrl);
            this.currentVideoUrl = bookmark.videoUrl;
            this.currentVideoTitle = bookmark.videoTitle || 'Bookmarked Video';
            
            if (!this.videoId) {
                this.showError('Invalid bookmark video URL');
                return;
            }

            // Clean up previous video completely
            this.cleanup();
            
            // Show loading message and main content
            this.showLoadingMessage();
            
            // Wait a bit for cleanup to complete
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Create the player with the bookmarked video
            await this.createPlayer();
            
            // Set the bookmarked timestamps directly
            this.timestamps = bookmark.timestamps || [];
            
            // Render the timestamps
            this.renderTimestamps();
            
            // Show the video container
            this.showVideoContainer();
            
            this.showSuccess(`Loaded: ${bookmark.name}`);
            
        } catch (error) {
            console.error('Error loading bookmark:', error);
            this.showError('Error loading bookmark: ' + error.message);
        }
    }

    async shareBookmark(index) {
        const bookmark = this.bookmarkManager.getAllBookmarks()[index];
        if (!bookmark) return;

        const shareText = this.generateShareText(bookmark);
        
        if (navigator.share) {
            try {
                await navigator.share({
                    title: `Timestamps for: ${bookmark.videoTitle}`,
                    text: shareText,
                    url: bookmark.videoUrl
                });
            } catch (error) {
                if (error.name !== 'AbortError') {
                    this.fallbackShare(shareText);
                }
            }
        } else {
            this.fallbackShare(shareText);
        }
    }

    deleteBookmark(index) {
        if (confirm('Are you sure you want to delete this bookmark collection?')) {
            this.bookmarkManager.deleteBookmark(index);
            this.renderSavedBookmarks();
            this.showSuccess('Bookmark deleted successfully!');
        }
    }

    closeModal() {
        document.getElementById('bookmark-modal').style.display = 'none';
        
        // Reset single timestamp state
        this.isBookmarkingSingleTimestamp = false;
        this.currentBookmarkTimestamp = null;
        
        // Clear all form inputs
        const inputs = document.querySelectorAll('#bookmark-modal input, #bookmark-modal textarea, #bookmark-modal select');
        inputs.forEach(input => {
            if (input.type === 'radio') {
                // Don't reset radio buttons - keep user's preference
                return;
            } else {
                input.value = '';
            }
        });
        
        // Hide all action sections
        document.getElementById('save-to-collection').style.display = 'none';
        document.getElementById('create-collection').style.display = 'none';
    }

    // Collection Management Methods
    showSaveBookmarkDialog() {
        const hasTimestamps = this.timestamps && this.timestamps.length > 0;
        const isSingleTimestamp = this.isBookmarkingSingleTimestamp && this.currentBookmarkTimestamp;
        
        if (!hasTimestamps && !isSingleTimestamp) {
            this.showError('No timestamps available to save');
            return;
        }
        
        // Set modal title based on what we're saving
        if (isSingleTimestamp) {
            const truncatedLabel = this.currentBookmarkTimestamp.label.length > 30 
                ? this.currentBookmarkTimestamp.label.substring(0, 30) + '...'
                : this.currentBookmarkTimestamp.label;
            document.getElementById('modal-title').textContent = `💾 Save "${truncatedLabel}"`;
        } else {
            document.getElementById('modal-title').textContent = '💾 Save All Timestamps to Collection';
        }
        
        document.getElementById('save-to-collection').style.display = 'block';
        document.getElementById('saved-bookmarks-list').style.display = 'none';
        document.getElementById('create-collection').style.display = 'none';
        
        // Populate existing collections dropdown
        this.populateCollectionDropdown();
        
        // Show preview if saving single timestamp
        this.showBookmarkPreview(isSingleTimestamp);
        
        // Set smart defaults
        this.setSmartDefaults(isSingleTimestamp);
        
        document.getElementById('bookmark-modal').style.display = 'flex';
    }

    setSmartDefaults(isSingleTimestamp) {
        const collections = this.bookmarkManager.getAllCollections();
        const hasCollections = collections.length > 0;
        
        // Get user's last preference or use smart default
        const lastChoice = localStorage.getItem('bookmark-collection-choice') || 
                           (hasCollections ? 'existing' : 'new');
        
        // Set the radio button
        const newRadio = document.getElementById('new-collection');
        const existingRadio = document.getElementById('existing-collection');
        
        if (lastChoice === 'existing' && hasCollections) {
            existingRadio.checked = true;
            newRadio.checked = false;
            this.toggleCollectionInputs('existing');
        } else {
            newRadio.checked = true;
            existingRadio.checked = false;
            this.toggleCollectionInputs('new');
        }
        
        // Set default collection name
        if (isSingleTimestamp) {
            const defaultName = `${this.currentBookmarkTimestamp.label} - ${this.currentVideoTitle || 'YouTube Video'}`;
            document.getElementById('new-collection-name').value = defaultName;
        } else {
            document.getElementById('new-collection-name').value = this.currentVideoTitle || 'My Bookmark Collection';
        }
        
        // Pre-select the last used collection if available
        const lastCollectionId = localStorage.getItem('last-used-collection');
        if (lastCollectionId && hasCollections) {
            const dropdown = document.getElementById('collection-dropdown');
            dropdown.value = lastCollectionId;
        }
    }

    showCreateCollectionDialog() {
        document.getElementById('modal-title').textContent = '📁 Create New Collection';
        document.getElementById('create-collection').style.display = 'block';
        document.getElementById('saved-bookmarks-list').style.display = 'none';
        document.getElementById('save-to-collection').style.display = 'none';
        document.getElementById('bookmark-modal').style.display = 'flex';
    }

    populateCollectionDropdown() {
        const dropdown = document.getElementById('collection-dropdown');
        const collections = this.bookmarkManager.getAllCollections();
        
        dropdown.innerHTML = '<option value="">Select a collection...</option>';
        collections.forEach(collection => {
            const option = document.createElement('option');
            option.value = collection.id;
            option.textContent = `${collection.name} (${collection.bookmarks.length} items)`;
            dropdown.appendChild(option);
        });
    }

    toggleCollectionInputs(choice) {
        const newInput = document.getElementById('new-collection-input');
        const existingSelect = document.getElementById('existing-collection-select');
        
        if (choice === 'new') {
            newInput.style.display = 'block';
            existingSelect.style.display = 'none';
        } else {
            newInput.style.display = 'none';
            existingSelect.style.display = 'block';
        }
    }

    saveToSelectedCollection() {
        const choice = document.querySelector('input[name="collection-choice"]:checked').value;
        
        // Remember user's choice
        localStorage.setItem('bookmark-collection-choice', choice);
        
        // Determine what timestamps to save
        const timestampsToSave = this.isBookmarkingSingleTimestamp && this.currentBookmarkTimestamp 
            ? [this.currentBookmarkTimestamp] 
            : this.timestamps;
        
        if (!timestampsToSave || timestampsToSave.length === 0) {
            this.showError('No timestamps to save');
            return;
        }
        
        if (choice === 'new') {
            const collectionName = document.getElementById('new-collection-name').value.trim();
            if (!collectionName) {
                this.showError('Please enter a collection name');
                return;
            }
            
            // Create new collection
            const collectionId = this.bookmarkManager.createCollection({
                name: collectionName,
                description: this.isBookmarkingSingleTimestamp 
                    ? `Single timestamp: ${this.currentBookmarkTimestamp.label}`
                    : `Collection for ${this.currentVideoTitle || 'YouTube Video'}`
            });
            
            // Remember this collection for next time
            localStorage.setItem('last-used-collection', collectionId);
            
            // Add bookmarks to the new collection
            const bookmarkData = {
                name: this.isBookmarkingSingleTimestamp 
                    ? `${this.currentBookmarkTimestamp.label} - ${this.currentVideoTitle || 'YouTube Video'}`
                    : collectionName,
                videoId: this.videoId,
                videoUrl: this.currentVideoUrl,
                videoTitle: this.currentVideoTitle,
                timestamps: timestampsToSave
            };
            
            this.bookmarkManager.addBookmarkToCollection(collectionId, bookmarkData);
            
            const message = this.isBookmarkingSingleTimestamp
                ? `Saved "${this.currentBookmarkTimestamp.label}" to new collection "${collectionName}"!`
                : `Created collection "${collectionName}" with ${timestampsToSave.length} timestamps!`;
            this.showSuccess(message);
            
        } else {
            const collectionId = document.getElementById('collection-dropdown').value;
            if (!collectionId) {
                this.showError('Please select a collection');
                return;
            }
            
            // Remember this collection for next time
            localStorage.setItem('last-used-collection', collectionId);
            
            const collection = this.bookmarkManager.getCollection(collectionId);
            const bookmarkData = {
                name: this.isBookmarkingSingleTimestamp
                    ? `${this.currentBookmarkTimestamp.label} - ${this.currentVideoTitle || 'YouTube Video'}`
                    : `${this.currentVideoTitle || 'YouTube Video'} - ${new Date().toLocaleDateString()}`,
                videoId: this.videoId,
                videoUrl: this.currentVideoUrl,
                videoTitle: this.currentVideoTitle,
                timestamps: timestampsToSave
            };
            
            this.bookmarkManager.addBookmarkToCollection(collectionId, bookmarkData);
            
            const message = this.isBookmarkingSingleTimestamp
                ? `Added "${this.currentBookmarkTimestamp.label}" to "${collection.name}"!`
                : `Added ${timestampsToSave.length} timestamps to "${collection.name}"!`;
            this.showSuccess(message);
        }
        
        // Reset single timestamp state
        this.isBookmarkingSingleTimestamp = false;
        this.currentBookmarkTimestamp = null;
        
        this.closeModal();
    }

    createNewCollection() {
        const name = document.getElementById('create-collection-name').value.trim();
        const description = document.getElementById('create-collection-description').value.trim();
        
        if (!name) {
            this.showError('Please enter a collection name');
            return;
        }
        
        const collectionId = this.bookmarkManager.createCollection({
            name: name,
            description: description
        });
        
        this.showSuccess(`Created collection "${name}"!`);
        this.closeModal();
    }

    showBookmarkPreview(isSingleTimestamp) {
        const previewDiv = document.getElementById('bookmark-preview');
        
        if (isSingleTimestamp && this.currentBookmarkTimestamp) {
            previewDiv.style.display = 'flex';
            previewDiv.innerHTML = `
                <span class="bookmark-preview-icon">🔖</span>
                <span class="bookmark-preview-time">${this.currentBookmarkTimestamp.time}</span>
                <span class="bookmark-preview-label">${this.escapeHtml(this.currentBookmarkTimestamp.label)}</span>
            `;
        } else {
            previewDiv.style.display = 'none';
        }
    }

    expandCollection(collectionId) {
        const collection = this.bookmarkManager.getCollection(collectionId);
        if (!collection) return;
        
        const container = document.getElementById('saved-bookmarks-list');
        container.innerHTML = `
            <div class="collection-header">
                <div class="collection-info">
                    <div class="collection-name">📁 ${this.escapeHtml(collection.name)}</div>
                    ${collection.description ? `<div class="collection-description">${this.escapeHtml(collection.description)}</div>` : ''}
                </div>
                <button class="bookmark-btn" onclick="app.renderSavedBookmarks()">← Back to Collections</button>
            </div>
        `;
        
        if (collection.bookmarks.length === 0) {
            container.innerHTML += `
                <div class="empty-bookmarks">
                    <p>📝 This collection is empty</p>
                    <p>Save some timestamps to this collection to see them here!</p>
                </div>
            `;
            return;
        }
        
        collection.bookmarks.forEach((bookmark, index) => {
            const item = document.createElement('div');
            item.className = 'saved-bookmark-item';
            
            const addedDate = new Date(bookmark.addedAt).toLocaleDateString();
            const timestampCount = bookmark.timestamps.length;
            
            item.innerHTML = `
                <div class="bookmark-item-header">
                    <span class="bookmark-name">${this.escapeHtml(bookmark.name)}</span>
                    <span class="bookmark-date">${addedDate}</span>
                </div>
                <div class="bookmark-video-info">
                    📹 ${this.escapeHtml(bookmark.videoTitle || 'YouTube Video')} • ${timestampCount} timestamp${timestampCount !== 1 ? 's' : ''}
                </div>
                <div class="bookmark-item-actions">
                    <button class="bookmark-item-btn load-btn" onclick="app.loadCollectionBookmark('${collectionId}', ${index})">
                        Load
                    </button>
                    <button class="bookmark-item-btn share-btn" onclick="app.shareCollectionBookmark('${collectionId}', ${index})">
                        Share
                    </button>
                    <button class="bookmark-item-btn delete-btn" onclick="app.deleteCollectionBookmark('${collectionId}', ${index})">
                        Delete
                    </button>
                </div>
            `;
            
            container.appendChild(item);
        });
    }

    shareCollection(collectionId) {
        const collection = this.bookmarkManager.getCollection(collectionId);
        if (!collection) return;
        
        let shareText = `📁 ${collection.name}\n`;
        if (collection.description) {
            shareText += `${collection.description}\n`;
        }
        shareText += `\n📚 Collection Contents (${collection.bookmarks.length} bookmarks):\n\n`;
        
        collection.bookmarks.forEach((bookmark, index) => {
            shareText += `${index + 1}. 🎬 ${bookmark.videoTitle || 'YouTube Video'}\n`;
            const videoId = this.extractVideoId(bookmark.videoUrl);
            bookmark.timestamps.forEach(ts => {
                const timestampUrl = this.createTimestampUrl(videoId, ts.seconds, bookmark.videoUrl);
                shareText += `   ${ts.time} - ${ts.label}\n   ${timestampUrl}\n\n`;
            });
        });
        
        this.fallbackShare(shareText);
    }

    deleteCollection(collectionId) {
        const collection = this.bookmarkManager.getCollection(collectionId);
        if (!collection) return;
        
        if (confirm(`Are you sure you want to delete the collection "${collection.name}"? This will delete all ${collection.bookmarks.length} bookmarks in it.`)) {
            this.bookmarkManager.deleteCollection(collectionId);
            this.renderSavedBookmarks();
            this.showSuccess(`Deleted collection "${collection.name}"`);
        }
    }

    loadCollectionBookmark(collectionId, bookmarkIndex) {
        const collection = this.bookmarkManager.getCollection(collectionId);
        if (!collection || !collection.bookmarks[bookmarkIndex]) return;
        
        const bookmark = collection.bookmarks[bookmarkIndex];
        this.loadBookmarkData(bookmark);
    }

    shareCollectionBookmark(collectionId, bookmarkIndex) {
        const collection = this.bookmarkManager.getCollection(collectionId);
        if (!collection || !collection.bookmarks[bookmarkIndex]) return;
        
        const bookmark = collection.bookmarks[bookmarkIndex];
        const shareText = this.generateShareText(bookmark);
        this.fallbackShare(shareText);
    }

    deleteCollectionBookmark(collectionId, bookmarkIndex) {
        const collection = this.bookmarkManager.getCollection(collectionId);
        if (!collection || !collection.bookmarks[bookmarkIndex]) return;
        
        const bookmark = collection.bookmarks[bookmarkIndex];
        if (confirm(`Are you sure you want to delete "${bookmark.name}" from this collection?`)) {
            collection.bookmarks.splice(bookmarkIndex, 1);
            const collections = this.bookmarkManager.getAllCollections();
            const collectionToUpdate = collections.find(c => c.id === collectionId);
            if (collectionToUpdate) {
                collectionToUpdate.bookmarks = collection.bookmarks;
                localStorage.setItem(this.bookmarkManager.collectionsKey, JSON.stringify(collections));
            }
            this.expandCollection(collectionId);
            this.showSuccess('Bookmark deleted from collection');
        }
    }

    loadLegacyBookmark(index) {
        const bookmarks = this.bookmarkManager.getAllBookmarks();
        const bookmark = bookmarks[index];
        if (bookmark) {
            this.loadBookmarkData(bookmark);
        }
    }

    async loadBookmarkData(bookmark) {
        try {
            console.log('Loading bookmark:', bookmark);
            
            // Close modal first
            this.closeModal();
            
            // Set the video URL in the input
            document.getElementById('youtube-url').value = bookmark.videoUrl;
            
            // Extract video ID and set current video data
            this.videoId = this.extractVideoId(bookmark.videoUrl);
            this.currentVideoUrl = bookmark.videoUrl;
            this.currentVideoTitle = bookmark.videoTitle || 'Bookmarked Video';
            
            if (!this.videoId) {
                this.showError('Invalid bookmark video URL');
                return;
            }

            // Clean up previous video completely
            this.cleanup();
            
            // Show loading message and main content
            this.showLoadingMessage();
            
            // Wait a bit for cleanup to complete
            await new Promise(resolve => setTimeout(resolve, 100));
            
            // Create the player with the bookmarked video
            await this.createPlayer();
            
            // Set the bookmarked timestamps directly
            this.timestamps = bookmark.timestamps || [];
            
            // Render the timestamps
            this.renderTimestamps();
            
            // Show the video container
            this.showVideoContainer();
            
            this.showSuccess(`Loaded: ${bookmark.name}`);
            
        } catch (error) {
            console.error('Error loading bookmark:', error);
            this.showError('Error loading bookmark: ' + error.message);
        }
    }
}

// Bookmark Manager Class
class BookmarkManager {
    constructor() {
        this.storageKey = 'youtube-timestamp-bookmarks';
        this.collectionsKey = 'youtube-bookmark-collections';
    }

    // Collection Management
    createCollection(collectionData) {
        const collections = this.getAllCollections();
        const newCollection = {
            id: Date.now().toString(),
            name: collectionData.name,
            description: collectionData.description || '',
            createdAt: new Date().toISOString(),
            bookmarks: []
        };
        collections.push(newCollection);
        localStorage.setItem(this.collectionsKey, JSON.stringify(collections));
        return newCollection.id;
    }

    getAllCollections() {
        try {
            const collections = localStorage.getItem(this.collectionsKey);
            return collections ? JSON.parse(collections) : [];
        } catch (error) {
            console.error('Error loading collections:', error);
            return [];
        }
    }

    getCollection(collectionId) {
        const collections = this.getAllCollections();
        return collections.find(c => c.id === collectionId);
    }

    addBookmarkToCollection(collectionId, bookmarkData) {
        const collections = this.getAllCollections();
        const collection = collections.find(c => c.id === collectionId);
        if (collection) {
            const bookmark = {
                ...bookmarkData,
                id: Date.now().toString(),
                addedAt: new Date().toISOString()
            };
            collection.bookmarks.push(bookmark);
            localStorage.setItem(this.collectionsKey, JSON.stringify(collections));
            return bookmark.id;
        }
        return null;
    }

    deleteCollection(collectionId) {
        const collections = this.getAllCollections();
        const filteredCollections = collections.filter(c => c.id !== collectionId);
        localStorage.setItem(this.collectionsKey, JSON.stringify(filteredCollections));
    }

    // Legacy bookmark methods (for backward compatibility)
    saveBookmark(bookmarkData) {
        const bookmarks = this.getAllBookmarks();
        bookmarks.push(bookmarkData);
        localStorage.setItem(this.storageKey, JSON.stringify(bookmarks));
    }

    getAllBookmarks() {
        try {
            const bookmarks = localStorage.getItem(this.storageKey);
            return bookmarks ? JSON.parse(bookmarks) : [];
        } catch (error) {
            console.error('Error loading bookmarks:', error);
            return [];
        }
    }

    deleteBookmark(index) {
        const bookmarks = this.getAllBookmarks();
        bookmarks.splice(index, 1);
        localStorage.setItem(this.storageKey, JSON.stringify(bookmarks));
    }

    clearAllBookmarks() {
        localStorage.removeItem(this.storageKey);
        localStorage.removeItem(this.collectionsKey);
    }
}

// Initialize the app when the page loads
let app;
document.addEventListener('DOMContentLoaded', () => {
    app = new YouTubeTimestampPlayer();
});

// Handle YouTube API loading
window.onYouTubeIframeAPIReady = function() {
    console.log('YouTube Iframe API is ready');
};