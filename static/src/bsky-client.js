/**
 * static/src/bsky-client.js
 * Rewritten from scratch on @bsky/sdk + @atproto/lex + @atproto/lex-password-session.
 */

import {
  Client,
  asAtUriString,
  asDatetimeString,
  currentDatetimeString,
} from '@atproto/lex';
import { PasswordSession } from '@atproto/lex-password-session';
import {
  api,
  getPreferences,
  post as postAction,
  updateSeenNotifications,
} from '@bsky/sdk';
import { app, com } from '@bsky/sdk/lexicons';
import { RichText } from '@bsky/sdk/richtext';

const SESSION_STORAGE_KEY = 'materialblue_lex_session';
const LEGACY_COOKIE_NAMES = [
  'bsky_access',
  'bsky_refresh',
  'bsky_did',
  'bsky_handle',
  'bsky_service',
];

function warnIfSlow(promise, timeoutMs, message) {
  const timeoutId = setTimeout(() => console.warn(message), timeoutMs);
  return Promise.resolve(promise).finally(() => clearTimeout(timeoutId));
}

function normalizeService(service) {
  const value = String(service || 'bsky.social').trim();
  const url = new URL(value.includes('://') ? value : `https://${value}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('PDS は HTTP または HTTPS の URL を入力してください');
  }
  return url.toString().replace(/\/$/, '');
}

function extractRkey(atUri) {
  if (!atUri) return '';
  const parts = String(atUri).split('/');
  return parts[parts.length - 1] || '';
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredSession(data) {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn('Failed to persist session:', err);
  }
}

export function clearStoredSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  for (const name of LEGACY_COOKIE_NAMES) {
    document.cookie = `${name}=; path=/; Secure; SameSite=Lax; max-age=0`;
    document.cookie = `${name}=; path=/; max-age=0`;
  }
}

/**
 * Resolve RichText facets (mentions, links, tags) using the authenticated client.
 */
async function buildRichText(text, resolver) {
  const raw = String(text || '');
  if (!raw) return { text: '', facets: undefined };
  try {
    const rt = await RichText.resolve(raw, { resolver });
    return { text: rt.text, facets: rt.facets?.length ? rt.facets : undefined };
  } catch {
    const rt = new RichText({ text: raw });
    return { text: rt.text, facets: undefined };
  }
}

export function createBskyClient() {
  const publicClient = new Client(api.app.urlPublic);
  let session = null;
  let client = null;
  let sessionData = loadStoredSession();

  const cache = {
    timeline: null,
    timelineLimit: null,
    timelineAt: 0,
    cursor: null,
    inFlight: null,
    moderationPrefs: null,
  };

  const bookmarks = {
    uris: new Set(),
    loaded: false,
  };

  function bindSession(nextSession) {
    session = nextSession;
    client = new Client(nextSession, { service: api.app.service });
  }

  function resetState() {
    session = null;
    client = null;
    sessionData = null;
    cache.timeline = null;
    cache.timelineLimit = null;
    cache.timelineAt = 0;
    cache.cursor = null;
    cache.inFlight = null;
    cache.moderationPrefs = null;
    bookmarks.uris.clear();
    bookmarks.loaded = false;
  }

  function sessionCallbacks() {
    return {
      onUpdated: (data) => {
        sessionData = data;
        saveStoredSession(data);
      },
      onDeleted: () => {
        clearStoredSession();
        resetState();
      },
    };
  }

  function requireClient() {
    if (!client || !session) {
      throw new Error('Not logged in');
    }
    return client;
  }

  const restoreSessionPromise = sessionData
    ? warnIfSlow(
        PasswordSession.resume(sessionData, sessionCallbacks())
          .then((resumed) => {
            bindSession(resumed);
          })
          .catch((err) => {
            console.warn('Session resume failed:', err);
            clearStoredSession();
            resetState();
          }),
        3000,
        'Session resume timed out after 3000ms',
      )
    : Promise.resolve();

  return {
    get client() {
      return client;
    },

    get publicClient() {
      return publicClient;
    },

    get did() {
      return client?.did || sessionData?.did || null;
    },

    get handle() {
      return sessionData?.handle || null;
    },

    get isLoggedIn() {
      return Boolean(client?.did);
    },

    get moderationPrefs() {
      return cache.moderationPrefs;
    },

    get timelineCursor() {
      return cache.cursor;
    },

    async ready() {
      try {
        await warnIfSlow(
          (async () => {
            await restoreSessionPromise;
            if (this.isLoggedIn) {
              await Promise.allSettled([
                this.syncBookmarks(),
                this.loadPreferences(),
              ]);
            }
          })(),
          4000,
          'Client ready timed out after 4000ms',
        );
      } catch (err) {
        console.warn('Client ready failed:', err);
      }
    },

    async login(identifier, appPassword, service) {
      try {
        const normalizedService = normalizeService(service);
        const created = await PasswordSession.login({
          service: normalizedService,
          identifier: String(identifier || '').trim(),
          password: String(appPassword || '').trim(),
          ...sessionCallbacks(),
        });
        bindSession(created);
        await Promise.allSettled([
          this.syncBookmarks(),
          this.loadPreferences(),
        ]);
        return sessionData;
      } catch (err) {
        clearStoredSession();
        resetState();
        throw err;
      }
    },

    async logout() {
      try {
        if (session?.logout) {
          await session.logout();
        }
      } finally {
        clearStoredSession();
        resetState();
      }
    },

    async loadPreferences() {
      if (!this.isLoggedIn) return null;
      try {
        const prefs = await requireClient().call(getPreferences);
        cache.moderationPrefs = prefs?.moderationPrefs || null;
        return prefs;
      } catch (err) {
        console.warn('Failed to load preferences:', err);
        return null;
      }
    },

    async getPublicProfile(actor) {
      return publicClient.call(app.bsky.actor.getProfile, { actor });
    },

    async timeline(limit = 30, options = {}) {
      const { force = false, ttlMs = 30000 } = options;
      const now = Date.now();
      if (!force && cache.timeline && cache.timelineLimit === limit && now - cache.timelineAt < ttlMs) {
        return cache.timeline;
      }
      const page = await this.timelinePage(limit, { cursor: null, force });
      cache.timelineAt = Date.now();
      cache.timelineLimit = limit;
      return page.feed;
    },

    async timelinePage(limit = 30, options = {}) {
      const c = requireClient();
      const { cursor = null, force = false } = options;

      if (!force && !cursor && cache.inFlight) {
        return cache.inFlight;
      }

      const params = { limit };
      if (cursor) params.cursor = cursor;

      const request = c.call(app.bsky.feed.getTimeline, params).then((data) => {
        const rawFeed = data?.feed || [];
        const selfDid = c.did;
        const filteredFeed = rawFeed.filter((item) => {
          if (!item.reply) return true;
          const parentAuthor = item.reply.parent?.author;
          if (parentAuthor) {
            const isFollowingParent = Boolean(parentAuthor.viewer?.following) || parentAuthor.did === selfDid;
            if (!isFollowingParent) return false;
          }
          return true;
        });

        const nextCursor = data?.cursor || null;
        if (!cursor) {
          cache.timeline = filteredFeed;
          cache.cursor = nextCursor;
          cache.timelineAt = Date.now();
          cache.timelineLimit = limit;
        }
        return { feed: filteredFeed, cursor: nextCursor };
      });

      if (!cursor) {
        cache.inFlight = request.finally(() => {
          cache.inFlight = null;
        });
        return cache.inFlight;
      }

      return request;
    },

    async post(text) {
      const c = requireClient();
      const rt = await buildRichText(text, c);
      return c.call(postAction, {
        text: rt.text,
        facets: rt.facets,
        createdAt: currentDatetimeString(),
      });
    },

    async postWithImage(text, imageFiles) {
      const c = requireClient();
      const rt = await buildRichText(text, c);
      const images = [];

      for (const file of imageFiles) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const encoding = file.type || 'image/jpeg';
        const upload = await c.uploadBlob(bytes, { encoding });
        const blob = upload?.blob ?? upload?.body?.blob ?? upload?.data?.blob;
        if (!blob) {
          throw new Error('Blob upload failed');
        }
        images.push({ image: blob, alt: '' });
      }

      return c.call(postAction, {
        text: rt.text,
        facets: rt.facets,
        embed: {
          $type: 'app.bsky.embed.images',
          images,
        },
        createdAt: currentDatetimeString(),
      });
    },

    async reply(uri, cid, text, replyContext = null) {
      const c = requireClient();
      const rt = await buildRichText(text, c);
      const parent = { uri: asAtUriString(uri), cid };
      const root = replyContext?.root
        ? { uri: asAtUriString(replyContext.root.uri), cid: replyContext.root.cid }
        : parent;

      return c.call(postAction, {
        text: rt.text,
        facets: rt.facets,
        reply: { root, parent },
        createdAt: currentDatetimeString(),
      });
    },

    async quote(uri, cid, text) {
      const c = requireClient();
      const rt = await buildRichText(text, c);
      return c.call(postAction, {
        text: rt.text,
        facets: rt.facets,
        embed: {
          $type: 'app.bsky.embed.record',
          record: { uri: asAtUriString(uri), cid },
        },
        createdAt: currentDatetimeString(),
      });
    },

    async batchLike(items) {
      const c = requireClient();
      if (!Array.isArray(items) || items.length === 0) return [];
      const writes = items.map(({ uri, cid }) => ({
        $type: 'com.atproto.repo.applyWrites#create',
        collection: 'app.bsky.feed.like',
        value: {
          $type: 'app.bsky.feed.like',
          subject: { uri: asAtUriString(uri), cid },
          createdAt: currentDatetimeString(),
        },
      }));
      const res = await c.call(
        com.atproto.repo.applyWrites,
        { repo: c.assertDid, writes },
        { service: null },
      );
      return res?.results || [];
    },

    async batchUnlike(likeUris) {
      const c = requireClient();
      if (!Array.isArray(likeUris) || likeUris.length === 0) return [];
      const writes = likeUris.map((likeUri) => ({
        $type: 'com.atproto.repo.applyWrites#delete',
        collection: 'app.bsky.feed.like',
        rkey: extractRkey(likeUri),
      }));
      const res = await c.call(
        com.atproto.repo.applyWrites,
        { repo: c.assertDid, writes },
        { service: null },
      );
      return res?.results || [];
    },

    async batchRepost(items) {
      const c = requireClient();
      if (!Array.isArray(items) || items.length === 0) return [];
      const writes = items.map(({ uri, cid }) => ({
        $type: 'com.atproto.repo.applyWrites#create',
        collection: 'app.bsky.feed.repost',
        value: {
          $type: 'app.bsky.feed.repost',
          subject: { uri: asAtUriString(uri), cid },
          createdAt: currentDatetimeString(),
        },
      }));
      const res = await c.call(
        com.atproto.repo.applyWrites,
        { repo: c.assertDid, writes },
        { service: null },
      );
      return res?.results || [];
    },

    async batchUnrepost(repostUris) {
      const c = requireClient();
      if (!Array.isArray(repostUris) || repostUris.length === 0) return [];
      const writes = repostUris.map((repostUri) => ({
        $type: 'com.atproto.repo.applyWrites#delete',
        collection: 'app.bsky.feed.repost',
        rkey: extractRkey(repostUri),
      }));
      const res = await c.call(
        com.atproto.repo.applyWrites,
        { repo: c.assertDid, writes },
        { service: null },
      );
      return res?.results || [];
    },

    async like(uri, cid) {
      const results = await this.batchLike([{ uri, cid }]);
      return results[0];
    },

    async unlike(likeUri) {
      const results = await this.batchUnlike([likeUri]);
      return results[0];
    },

    async repost(uri, cid) {
      const results = await this.batchRepost([{ uri, cid }]);
      return results[0];
    },

    async unrepost(repostUri) {
      const results = await this.batchUnrepost([repostUri]);
      return results[0];
    },

    async posts(uris) {
      const c = requireClient();
      if (!Array.isArray(uris) || uris.length === 0) return [];
      const allPosts = [];
      for (let i = 0; i < uris.length; i += 25) {
        const chunk = uris.slice(i, i + 25).map((u) => asAtUriString(u));
        const res = await c.call(app.bsky.feed.getPosts, { uris: chunk });
        if (res?.posts) allPosts.push(...res.posts);
      }
      return allPosts;
    },

    async notifications(limit = 50) {
      const c = requireClient();
      const res = await c.call(app.bsky.notification.listNotifications, { limit });
      return (res?.notifications || []).map((notification) => ({
        ...notification,
        isRead: notification.isRead ?? false,
      }));
    },

    async unreadCount() {
      if (!this.isLoggedIn) return 0;
      const res = await requireClient().call(app.bsky.notification.getUnreadCount, {});
      return res?.count ?? 0;
    },

    async markNotificationsSeen(seenAt = new Date().toISOString()) {
      const c = requireClient();
      return c.call(updateSeenNotifications, asDatetimeString(seenAt));
    },

    async updateSeen(seenAt = new Date().toISOString()) {
      return this.markNotificationsSeen(seenAt);
    },

    async save(uri, cid) {
      const c = requireClient();
      const bookmarkMethod = app.bsky.bookmark?.createBookmark;
      if (!bookmarkMethod) throw new Error('Bookmark API unavailable');
      await c.call(bookmarkMethod, { uri: asAtUriString(uri), cid });
      bookmarks.uris.add(uri);
      return { uri, saved: true };
    },

    async unsave(uri, cid) {
      const c = requireClient();
      const bookmarkMethod = app.bsky.bookmark?.deleteBookmark;
      if (!bookmarkMethod) throw new Error('Bookmark API unavailable');
      await c.call(bookmarkMethod, { uri: asAtUriString(uri), cid });
      bookmarks.uris.delete(uri);
      return { uri, saved: false };
    },

    async syncBookmarks(limit = 100) {
      const c = requireClient();
      bookmarks.uris.clear();
      const bookmarkMethod = app.bsky.bookmark?.getBookmarks;
      if (!bookmarkMethod) {
        bookmarks.loaded = true;
        return [];
      }
      let cursor;
      do {
        const res = await c.call(bookmarkMethod, cursor ? { limit, cursor } : { limit });
        const page = res?.bookmarks || [];
        page.forEach((b) => {
          if (b?.subject?.uri) bookmarks.uris.add(b.subject.uri);
        });
        cursor = res?.cursor;
      } while (cursor);
      bookmarks.loaded = true;
      return Array.from(bookmarks.uris);
    },

    isSaved(uri) {
      if (!this.isLoggedIn || !bookmarks.loaded) return false;
      return bookmarks.uris.has(uri);
    },
  };
}
