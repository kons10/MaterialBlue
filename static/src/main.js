/**
 * static/src/main.js
 * Rewritten application controller powered by @bsky/sdk, @atproto/lex,
 * @bsky/sdk/richtext, and @bsky/sdk/moderation.
 */

import { RichText } from '@bsky/sdk/richtext';
import { moderatePost } from '@bsky/sdk/moderation';
import { clearStoredSession, createBskyClient } from '/src/bsky-client.js';
import {
  formatCompactNumber,
  formatRelativeTime,
  getCurrentLocale,
  initI18n,
  setLocale,
  t,
} from '/src/i18n.js';
import '/src/components/mb-post.js';

const MAX_IMAGES = 4;
const MAX_POST_GRAPHEMES = 300;
const MESSAGE_DURATION = 4500;

const client = createBskyClient();

const elements = {
  loginBtn: document.getElementById('loginBtn'),
  loginCard: document.getElementById('login'),
  timelineCard: document.getElementById('timeline-card'),
  notificationsCard: document.getElementById('notifications-card'),
  settingsCard: document.getElementById('settings-card'),
  refreshBtn: document.getElementById('refreshBtn'),
  seeMoreBtn: document.getElementById('seeMoreBtn'),
  timelineBottom: document.getElementById('timelineBottom'),
  timeline: document.getElementById('timeline'),
  logoutBtn: document.getElementById('logoutBtn'),
  notificationsRefreshBtn: document.getElementById('notificationsRefreshBtn'),
  notificationsSeenBtn: document.getElementById('notificationsSeenBtn'),
  postBtn: document.getElementById('postBtn'),
  postText: document.getElementById('postText'),
  imageUploadBtn: document.getElementById('imageUploadBtn'),
  imageInput: document.getElementById('imageInput'),
  imageCount: document.getElementById('imageCount'),
  imagePreview: document.getElementById('imagePreview'),
  loading: document.getElementById('loading'),
  errorMessage: document.getElementById('errorMessage'),
  clearCacheBtn: document.getElementById('clearCacheBtn'),
  clearCookiesBtn: document.getElementById('clearCookiesBtn'),
  localeSelect: document.getElementById('localeSelect'),
};

let timelineLoading = false;
let timelineCursor = null;
let timelineHasMore = false;
let notificationsLoading = false;
let selectedImages = [];
let messageTimer = null;

function showBanner(text, variant = 'error') {
  const el = elements.errorMessage;
  if (!el) return;
  if (messageTimer) clearTimeout(messageTimer);

  el.textContent = text;
  el.style.display = 'block';
  if (variant === 'success') {
    el.style.background = 'var(--md-sys-color-primary-container, #bbdefb)';
    el.style.color = 'var(--md-sys-color-on-primary-container, #0d47a1)';
  } else {
    el.style.background = '';
    el.style.color = '';
  }

  messageTimer = setTimeout(() => {
    el.style.display = 'none';
  }, MESSAGE_DURATION);
}

function showError(messageKey, params = {}) {
  showBanner(t(messageKey, params), 'error');
}

function showSuccess(messageKey, params = {}) {
  showBanner(t(messageKey, params), 'success');
}

function showLoading(show) {
  if (elements.loading) {
    elements.loading.style.display = show ? 'block' : 'none';
  }
}

function normalizePath(pathname) {
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

function navigateTo(path) {
  const target = normalizePath(path);
  if (normalizePath(window.location.pathname) !== target) {
    window.history.pushState({}, '', target);
    initializeView();
  }
}

function shouldHandleClientNavigation(event) {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

function showCard(activeCardId) {
  const mapping = {
    login: elements.loginCard,
    timeline: elements.timelineCard,
    notifications: elements.notificationsCard,
    settings: elements.settingsCard,
  };
  Object.entries(mapping).forEach(([key, card]) => {
    if (!card) return;
    const isVisible = key === activeCardId;
    card.hidden = !isVisible;
    card.style.display = isVisible ? 'block' : 'none';
  });
}

function syncSidebarByAuthState() {
  const loggedIn = client.isLoggedIn;

  document.querySelectorAll('[data-nav-item="login"]').forEach((navItem) => {
    navItem.style.display = loggedIn ? 'none' : 'flex';
    navItem.setAttribute('aria-disabled', String(loggedIn));
  });
  document.querySelectorAll('[data-nav-item="timeline"], [data-nav-item="notifications"]').forEach((navItem) => {
    navItem.style.display = loggedIn ? 'flex' : 'none';
    navItem.setAttribute('aria-disabled', String(!loggedIn));
  });
  document.querySelectorAll('[data-nav-item="settings"]').forEach((navItem) => {
    navItem.style.display = 'flex';
    navItem.setAttribute('aria-disabled', 'false');
  });
}

function setActiveSidebarItem(key) {
  document.querySelectorAll('.sidebar-nav md-text-button, .bottom-nav-item').forEach((link) => {
    link.classList.toggle('active', link.dataset.navItem === key);
  });
}

function showLogin() {
  showCard('login');
  setActiveSidebarItem('login');
}

function showTimeline() {
  showCard('timeline');
  setActiveSidebarItem('timeline');
  loadTimeline();
}

function showNotifications() {
  showCard('notifications');
  setActiveSidebarItem('notifications');
  loadNotifications();
}

function showSettings() {
  showCard('settings');
  setActiveSidebarItem('settings');
  if (elements.localeSelect) {
    elements.localeSelect.value = getCurrentLocale();
  }
}

function initializeView() {
  syncSidebarByAuthState();
  const path = normalizePath(window.location.pathname);

  const routes = {
    '/settings/': showSettings,
    '/home/': () => (client.isLoggedIn ? showTimeline() : navigateTo('/login/')),
    '/notifications/': () => (client.isLoggedIn ? showNotifications() : navigateTo('/login/')),
    '/login/': () => (client.isLoggedIn ? navigateTo('/home/') : showLogin()),
  };

  if (routes[path]) {
    routes[path]();
  } else {
    navigateTo(client.isLoggedIn ? '/home/' : '/login/');
  }
}

function getPostText(field) {
  if (field?.value !== undefined) return String(field.value).trim();
  const textarea =
    field?.querySelector('textarea') ||
    field?.shadowRoot?.querySelector('textarea') ||
    field?.shadowRoot?.querySelector('input');
  return textarea ? textarea.value.trim() : '';
}

function clearPostText(field) {
  if (field?.value !== undefined) {
    field.value = '';
    return;
  }
  const textarea =
    field?.querySelector('textarea') ||
    field?.shadowRoot?.querySelector('textarea');
  if (textarea) textarea.value = '';
}

function createPostActions() {
  return {
    requestText: ({ kind }) =>
      window.prompt(t(kind === 'quote' ? 'post.quotePrompt' : 'post.replyPrompt')),
    reply: ({ post: target, text, reply }) => client.reply(target.uri, target.cid, text, reply),
    repost: ({ post: target }) => client.repost(target.uri, target.cid),
    unrepost: ({ repostUri }) => client.unrepost(repostUri),
    quote: ({ post: target, text }) => client.quote(target.uri, target.cid, text),
    like: ({ post: target }) => client.like(target.uri, target.cid),
    unlike: ({ likeUri }) => client.unlike(likeUri),
    isSaved: ({ post: target }) => client.isSaved(target.uri),
    save: ({ post: target }) => client.save(target.uri, target.cid),
    unsave: ({ post: target }) => client.unsave(target.uri, target.cid),
    share: async ({ post: target, url }) => {
      if (!url) return;
      if (navigator.share) {
        try {
          await navigator.share({
            title: t('post.shareTitle', { handle: target.author?.handle || '' }),
            text: target.record?.text || '',
            url,
          });
        } catch (error) {
          if (error.name !== 'AbortError') throw error;
        }
      } else {
        await navigator.clipboard.writeText(url);
      }
    },
  };
}

function shouldFilterPost(post) {
  if (!client.moderationPrefs || !client.did) return false;
  try {
    const decision = moderatePost(post, {
      userDid: client.did,
      prefs: client.moderationPrefs,
      labelDefs: {},
    });
    return decision.ui('contentList').filter;
  } catch {
    return false;
  }
}

function setupMbPostListeners() {
  if (window.__mbPostListenersSetup) return;
  window.__mbPostListenersSetup = true;

  document.addEventListener('mb-post-open-url', (event) => {
    const url = event.detail?.url;
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  });

  ['mb-post:repost', 'mb-post:reply', 'mb-post:quote'].forEach((eventName) => {
    document.addEventListener(eventName, () => loadTimeline(true));
  });
}

function updateSeeMoreButton(loadingMore) {
  if (!elements.timelineBottom || !elements.seeMoreBtn) return;
  elements.timelineBottom.style.display = timelineHasMore ? 'flex' : 'none';
  elements.seeMoreBtn.disabled = loadingMore || !timelineHasMore;
  elements.seeMoreBtn.innerHTML = loadingMore
    ? `<md-icon slot="icon">hourglass_empty</md-icon>${t('common.loading')}`
    : `<md-icon slot="icon">expand_more</md-icon>${t('navigation.seeMore')}`;
}

async function loadTimeline(force = false, append = false) {
  if (timelineLoading) return;
  if (append && !timelineHasMore) return;

  timelineLoading = true;
  showLoading(true);
  updateSeeMoreButton(true);

  try {
    const page = append
      ? await client.timelinePage(20, { cursor: timelineCursor })
      : await client.timelinePage(20, { force });

    const feed = page.feed || [];
    timelineCursor = page.cursor;
    timelineHasMore = Boolean(page.cursor);

    const container = elements.timeline;
    if (!container) return;

    const existingUris = new Set(
      Array.from(container.querySelectorAll('mb-post[data-post-uri]')).map(
        (el) => el.dataset.postUri,
      ),
    );

    const actions = createPostActions();
    const fragment = document.createDocumentFragment();

    feed.forEach((item) => {
      const post = item.post;
      if (!post?.uri || existingUris.has(post.uri)) return;
      if (shouldFilterPost(post)) return;
      existingUris.add(post.uri);

      const hydratedPost =
        item.reason?.$type === 'app.bsky.feed.defs#reasonRepost'
          ? { ...post, reason: item.reason }
          : post;

      const postEl = document.createElement('mb-post');
      postEl.post = hydratedPost;
      postEl.translator = t;
      postEl.formatters = { formatRelativeTime, formatCompactNumber };
      postEl.actions = actions;
      postEl.dataset.postUri = post.uri;

      fragment.appendChild(postEl);
      fragment.appendChild(document.createElement('md-divider'));
    });

    if (fragment.childNodes.length === 0) {
      if (container.children.length > 0) {
        showError(append ? 'notifications.noMorePosts' : 'notifications.noNewPosts');
      }
      return;
    }

    if (append) {
      container.appendChild(fragment);
    } else {
      container.insertBefore(fragment, container.firstChild);
    }

    setupMbPostListeners();
  } catch (err) {
    console.error('Timeline load error:', err);
    showError('errors.fetchFailed');
  } finally {
    showLoading(false);
    timelineLoading = false;
    updateSeeMoreButton(false);
  }
}

function updateNotificationBadge(count) {
  document.querySelectorAll('[data-nav-item="notifications"]').forEach((navItem) => {
    const existing = navItem.querySelector('.notification-badge');
    if (existing) existing.remove();
    if (!count || count <= 0) return;

    const badge = document.createElement('span');
    badge.className = 'notification-badge';
    badge.textContent = count > 99 ? '99+' : String(count);
    navItem.appendChild(badge);
  });
}

async function loadNotifications() {
  if (notificationsLoading) return;
  notificationsLoading = true;
  showLoading(true);

  try {
    const notifications = await client.notifications();
    const postUris = [
      ...new Set(
        notifications
          .map((n) => {
            if (n.reasonSubject) return n.reasonSubject;
            if (n.record?.$type === 'app.bsky.feed.post') return n.uri || null;
            return null;
          })
          .filter(Boolean),
      ),
    ];

    const posts = await client.posts(postUris);
    const postsByUri = new Map(posts.map((p) => [p.uri, p]));

    notifications.forEach((n) => {
      const targetUri =
        n.reasonSubject || (n.record?.$type === 'app.bsky.feed.post' ? n.uri : null);
      n.targetPostUri = targetUri || null;
      n.post = targetUri ? postsByUri.get(targetUri) || null : null;
    });

    window.__materialBlueNotifications = notifications;
    window.dispatchEvent(
      new CustomEvent('materialblue:notifications', { detail: { notifications } }),
    );

    // Automatically mark notifications as seen when opening the notifications view.
    const hasUnread = notifications.some((n) => !n.isRead);
    if (hasUnread) {
      updateNotificationBadge(0);
      client.markNotificationsSeen().catch((err) => {
        console.warn('Auto mark-seen failed:', err);
      });
    } else {
      updateNotificationBadge(0);
    }
  } catch (err) {
    console.error('Notifications load error:', err);
    showError('errors.fetchFailed');
  } finally {
    showLoading(false);
    notificationsLoading = false;
  }
}

function updateImagePreview() {
  const { imagePreview, imageCount } = elements;
  if (!imagePreview || !imageCount) return;

  Array.from(imagePreview.querySelectorAll('img')).forEach((img) => {
    if (img.dataset.objectUrl) URL.revokeObjectURL(img.dataset.objectUrl);
  });

  imagePreview.innerHTML = '';
  imageCount.textContent =
    selectedImages.length > 0
      ? t('post.imageCountSelected', { count: selectedImages.length })
      : '';

  selectedImages.forEach((file, index) => {
    const container = document.createElement('div');
    container.style.position = 'relative';

    const img = document.createElement('img');
    const objectUrl = URL.createObjectURL(file);
    img.src = objectUrl;
    img.dataset.objectUrl = objectUrl;
    img.style.cssText = 'width:80px;height:80px;object-fit:cover;border-radius:8px;';

    const removeBtn = document.createElement('md-icon-button');
    const icon = document.createElement('md-icon');
    icon.textContent = 'close';
    removeBtn.appendChild(icon);
    removeBtn.style.cssText =
      'position:absolute;top:-8px;right:-8px;background-color:var(--md-sys-color-error);color:white;border-radius:50%;width:24px;height:24px;font-size:16px;';
    removeBtn.addEventListener('click', () => {
      selectedImages.splice(index, 1);
      updateImagePreview();
    });

    container.append(img, removeBtn);
    imagePreview.appendChild(container);
  });
}

function bindEvents() {
  window.addEventListener('popstate', initializeView);

  document.querySelectorAll('.sidebar-nav md-text-button, .bottom-nav-item').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (!shouldHandleClientNavigation(event)) return;
      const href = link.getAttribute('href');
      if (!href) return;
      event.preventDefault();
      navigateTo(href);
    });
  });

  elements.loginBtn?.addEventListener('click', async () => {
    const id = document.getElementById('id')?.value.trim() || '';
    const pw = document.getElementById('pw')?.value.trim() || '';
    const pds = document.getElementById('pds')?.value.trim() || '';
    if (!id || !pw || !pds) {
      showError('login.required');
      return;
    }

    elements.loginBtn.disabled = true;
    showLoading(true);
    try {
      await client.login(id, pw, pds);
      window.location.replace('/home/');
    } catch {
      showError('errors.loginFailed');
    } finally {
      elements.loginBtn.disabled = false;
      showLoading(false);
    }
  });

  elements.logoutBtn?.addEventListener('click', async () => {
    await client.logout();
    navigateTo('/login/');
    syncSidebarByAuthState();
  });

  elements.refreshBtn?.addEventListener('click', async () => {
    elements.refreshBtn.disabled = true;
    await loadTimeline(true);
    elements.refreshBtn.disabled = false;
  });

  elements.seeMoreBtn?.addEventListener('click', async () => {
    elements.seeMoreBtn.disabled = true;
    await loadTimeline(false, true);
    elements.seeMoreBtn.disabled = false;
  });

  elements.notificationsRefreshBtn?.addEventListener('click', async () => {
    elements.notificationsRefreshBtn.disabled = true;
    await loadNotifications();
    elements.notificationsRefreshBtn.disabled = false;
  });

  elements.notificationsSeenBtn?.addEventListener('click', async () => {
    elements.notificationsSeenBtn.disabled = true;
    try {
      await client.markNotificationsSeen();
      updateNotificationBadge(0);
      showSuccess('notifications.markedAsSeen');
    } catch {
      showError('errors.fetchFailed');
    } finally {
      elements.notificationsSeenBtn.disabled = false;
    }
  });

  elements.localeSelect?.addEventListener('change', async () => {
    try {
      await setLocale(elements.localeSelect.value);
      location.reload();
    } catch {
      showError('errors.localeChangeFailed');
    }
  });

  elements.clearCacheBtn?.addEventListener('click', async () => {
    elements.clearCacheBtn.disabled = true;
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
        showSuccess('settings.clearCache');
      } else {
        showError('errors.cacheNotSupported');
      }
    } catch {
      showError('errors.fetchFailed');
    } finally {
      elements.clearCacheBtn.disabled = false;
    }
  });

  elements.clearCookiesBtn?.addEventListener('click', async () => {
    if (!window.confirm(t('settings.cookiesDescription'))) return;
    elements.clearCookiesBtn.disabled = true;
    try {
      if (client.isLoggedIn) await client.logout();
      clearStoredSession();
      document.cookie.split(';').forEach((cookie) => {
        const eqPos = cookie.indexOf('=');
        const name = (eqPos > -1 ? cookie.slice(0, eqPos) : cookie).trim();
        if (!name) return;
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`;
        document.cookie = `${name}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/;Secure;SameSite=Lax`;
      });
      setTimeout(() => {
        window.location.href = '/login/';
      }, 800);
    } catch {
      showError('errors.cookieDeleteError');
      elements.clearCookiesBtn.disabled = false;
    }
  });

  elements.imageUploadBtn?.addEventListener('click', () => elements.imageInput?.click());
  elements.imageInput?.addEventListener('change', (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    const remaining = MAX_IMAGES - selectedImages.length;
    if (files.length > remaining) showError('post.maxImages');
    selectedImages.push(...files.slice(0, Math.max(0, remaining)));
    updateImagePreview();
    elements.imageInput.value = '';
  });

  elements.postBtn?.addEventListener('click', async () => {
    const text = getPostText(elements.postText);
    if (!text && selectedImages.length === 0) {
      showError('login.required');
      return;
    }

    const graphemeCount = new RichText({ text }).graphemeLength;
    if (graphemeCount > MAX_POST_GRAPHEMES) {
      showError('errors.graphemeLimit', { count: graphemeCount });
      return;
    }

    elements.postBtn.disabled = true;
    elements.postBtn.textContent = t('post.posting');

    try {
      if (selectedImages.length > 0) {
        await client.postWithImage(text, selectedImages);
        selectedImages = [];
        updateImagePreview();
      } else {
        await client.post(text);
      }
      clearPostText(elements.postText);
      showSuccess('post.posted');
      await loadTimeline(true);
    } catch (err) {
      console.error('Post failed:', err);
      showError('errors.postFailed');
    } finally {
      elements.postBtn.disabled = false;
      elements.postBtn.innerHTML = `<md-icon slot="icon">send</md-icon>${t('post.submit')}`;
    }
  });

  elements.postText?.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && elements.postBtn && !elements.postBtn.disabled) {
      event.preventDefault();
      elements.postBtn.click();
    }
  });
}

async function bootstrap() {
  bindEvents();
  try {
    await initI18n();
    await client.ready();
    if (client.isLoggedIn) {
      client.unreadCount().then(updateNotificationBadge).catch(() => {});
    }
  } catch (err) {
    console.error('Client initialization failed:', err);
  }
  initializeView();
}

bootstrap();
