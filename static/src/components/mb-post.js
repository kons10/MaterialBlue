/**
 * mb-post - MaterialBlue Post Web Component
 *
 * Self-contained Light DOM renderer powered by @bsky/sdk/richtext
 * while preserving the full Material Design 3 class contract.
 */

import { RichText } from '@bsky/sdk/richtext';

const fallbackT = (key, params = {}) =>
  String(key).replace(/\{(\w+)\}/g, (m, k) => params[k] ?? m);

const fallbackRelativeTime = (value, t = fallbackT) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return t('datetime.justNow');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return t('datetime.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('datetime.hoursAgo', { count: hours });
  return t('datetime.daysAgo', { count: Math.floor(hours / 24) });
};

const fallbackCompactNumber = (value) =>
  new Intl.NumberFormat(undefined, { notation: 'compact' }).format(value);

const ICONS = {
  account: 'account_circle',
  reply: 'reply',
  repost: 'repeat',
  repostFilled: 'repeat_on',
  like: 'favorite',
  likeFilled: 'favorite',
  bookmark: 'bookmark',
  bookmarkFilled: 'bookmark',
  quote: 'format_quote',
  share: 'share',
  more: 'more_vert',
  verified: 'verified',
  image: 'image',
  video: 'videocam',
  link: 'link',
  external: 'open_in_new',
  warning: 'warning',
  analytics: 'analytics',
};

function formatCount(count, formatter = fallbackCompactNumber) {
  if (count === null || count === undefined || count <= 0) return '';
  return formatter(count);
}

function createAvatar(author) {
  const avatar = document.createElement('img');
  avatar.className = 'mb-post-avatar';
  avatar.alt = author?.displayName || author?.handle || '';
  avatar.loading = 'lazy';
  if (author?.avatar) {
    avatar.src = author.avatar;
  }
  avatar.addEventListener('error', () => avatar.removeAttribute('src'), { once: true });
  return avatar;
}

function createAuthorLine(author, _isRepost = false, t = fallbackT) {
  const authorLine = document.createElement('div');
  authorLine.className = 'mb-post-author-line';

  const displayName = document.createElement('span');
  displayName.className = 'mb-post-author-name md-typescale-body-large';
  displayName.textContent = author?.displayName || author?.handle || t('post.authorFallback');
  authorLine.appendChild(displayName);

  if (author?.handle) {
    const handle = document.createElement('span');
    handle.className = 'mb-post-author-handle md-typescale-body-small';
    handle.textContent = `@${author.handle}`;
    authorLine.appendChild(handle);
  }

  return authorLine;
}

function createActionButton(iconKey, labelKey, count, options = {}) {
  const iconOnly = Boolean(options.iconOnly);
  const toggle = Boolean(options.toggle);
  const selected = Boolean(options.filled);
  const label = (options.t || fallbackT)(labelKey);
  const btn = document.createElement(iconOnly ? 'md-icon-button' : 'md-text-button');
  btn.type = 'button';

  const icon = document.createElement('md-icon');
  if (!iconOnly) {
    btn.hasIcon = true;
    icon.slot = 'icon';
  }
  icon.textContent = ICONS[iconKey];
  btn.appendChild(icon);

  if (toggle) {
    btn.setAttribute('aria-pressed', String(selected));
    if (iconOnly) {
      btn.toggle = true;
      btn.selected = selected;
      const selectedIcon = document.createElement('md-icon');
      selectedIcon.slot = 'selected';
      selectedIcon.className = 'is-filled';
      selectedIcon.textContent = ICONS[`${iconKey}Filled`];
      btn.appendChild(selectedIcon);
    }
  }

  if (iconOnly) {
    btn.setAttribute('aria-label', label);
    btn.classList.add('mb-post-action-icon-button');
  }

  const container = document.createElement('span');
  container.className = 'mb-post-action';
  container.appendChild(btn);

  let textNode = null;
  if (!iconOnly) {
    textNode = document.createTextNode('');
    btn.appendChild(textNode);
  }

  const update = (newSelected = selected, newCount = count) => {
    if (toggle) {
      const isSelected = Boolean(newSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
      if (iconOnly) {
        btn.selected = isSelected;
      } else {
        icon.textContent = isSelected ? ICONS[`${iconKey}Filled`] : ICONS[iconKey];
        icon.classList.toggle('is-filled', isSelected);
      }
    }
    const countText = formatCount(newCount, options.formatCompactNumber);
    if (iconOnly) {
      btn.setAttribute('aria-label', countText ? `${label}, ${countText}` : label);
    } else if (textNode) {
      textNode.textContent = countText || label;
    }
  };

  update(selected, count);
  return { btn, container, update };
}

function createReplyThread(reply, t = fallbackT) {
  if (!reply) return null;

  const posts = [];
  const { root, parent } = reply;

  if (root?.uri && root.uri !== parent?.uri) {
    posts.push({ ...root, _isRoot: true });
  }
  if (parent?.uri) {
    posts.push({ ...parent, _isParent: true });
  }
  if (posts.length === 0) return null;

  const threadContainer = document.createElement('div');
  threadContainer.className = 'mb-post-reply-thread';

  posts.forEach((replyPost) => {
    const card = document.createElement('div');
    card.className = 'mb-post-reply-card';

    const author = createAuthorLine(replyPost.author, false, t);
    author.classList.add('mb-post-reply-author');

    if (replyPost._isRoot || replyPost._isParent) {
      const badge = document.createElement('span');
      badge.className = 'mb-post-reply-badge md-typescale-label-small';
      badge.textContent = t(replyPost._isRoot ? 'post.replyRoot' : 'post.replyParent');
      badge.dataset.kind = replyPost._isRoot ? 'root' : 'parent';
      author.appendChild(badge);
    }

    const text = document.createElement('div');
    text.className = 'mb-post-reply-text md-typescale-body-small';
    text.textContent = replyPost.record?.text || '';

    card.appendChild(author);
    if (text.textContent) card.appendChild(text);
    threadContainer.appendChild(card);
  });

  return threadContainer;
}

function createFacetLink(text, url, host) {
  const link = document.createElement('a');
  link.className = 'mb-post-facet-link';
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = text;
  link.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    host.dispatchEvent(new CustomEvent('mb-post-open-url', {
      bubbles: true,
      composed: true,
      detail: { url },
    }));
  });
  return link;
}

function createPostText(record, host) {
  if (!record?.text) return null;

  const textContainer = document.createElement('div');
  textContainer.className = 'mb-post-text md-typescale-body-large';

  try {
    const rt = new RichText({ text: record.text, facets: record.facets });
    for (const segment of rt.segments()) {
      if (segment.isLink() && segment.link?.uri) {
        textContainer.appendChild(createFacetLink(segment.text, segment.link.uri, host));
      } else if (segment.isMention() && segment.mention?.did) {
        textContainer.appendChild(
          createFacetLink(segment.text, `https://bsky.app/profile/${segment.mention.did}`, host),
        );
      } else if (segment.isTag() && segment.tag?.tag) {
        textContainer.appendChild(
          createFacetLink(segment.text, `https://bsky.app/hashtag/${encodeURIComponent(segment.tag.tag)}`, host),
        );
      } else {
        textContainer.appendChild(document.createTextNode(segment.text));
      }
    }
  } catch {
    textContainer.textContent = record.text;
  }

  return textContainer;
}

function buildNestedPost(recordEmbed, context, t) {
  const miniPost = document.createElement('mb-post');
  miniPost.classList.add('mb-post-nested');
  miniPost.translator = t;
  miniPost.formatters = context.formatters || {};
  miniPost.post = {
    uri: recordEmbed.uri || '',
    cid: recordEmbed.cid || '',
    author: recordEmbed.author,
    record: recordEmbed.value || {},
    embed: recordEmbed.embeds?.[0] || recordEmbed.embed,
    indexedAt: recordEmbed.indexedAt || recordEmbed.value?.createdAt,
  };
  return miniPost;
}

function createEmbed(embed, record, context = {}) {
  const t = context.translator || fallbackT;
  if (!embed) return null;

  const embedContainer = document.createElement('div');
  embedContainer.className = 'mb-post-embed';
  const type = embed.$type?.replace(/#view$/, '');

  switch (type) {
    case 'app.bsky.embed.images': {
      const images = embed.images || record?.embed?.images || [];
      if (images.length > 0) {
        const imageContainer = document.createElement('div');
        imageContainer.className = 'mb-post-images';

        images.forEach((img) => {
          const url = img.fullsize || img.thumbnail;
          const imgElement = document.createElement('img');
          imgElement.className = 'mb-post-image';
          imgElement.src = url;
          imgElement.alt = img.alt || '';
          imgElement.loading = 'lazy';
          imgElement.addEventListener('click', () => {
            embedContainer.dispatchEvent(new CustomEvent('mb-post-open-url', {
              bubbles: true,
              composed: true,
              detail: { url },
            }));
          });
          imageContainer.appendChild(imgElement);
        });

        embedContainer.appendChild(imageContainer);
      }
      break;
    }

    case 'app.bsky.embed.video': {
      const videoContainer = document.createElement('div');
      videoContainer.className = 'mb-post-video';
      const icon = document.createElement('md-icon');
      icon.className = 'mb-post-video-icon';
      icon.textContent = ICONS.video;
      const label = document.createElement('div');
      label.className = 'md-typescale-body-medium mb-post-video-label';
      label.textContent = t('post.videoEmbed');
      videoContainer.append(icon, label);
      embedContainer.appendChild(videoContainer);
      break;
    }

    case 'app.bsky.embed.external': {
      const external = embed.external;
      if (external) {
        const card = document.createElement('div');
        card.className = 'mb-post-external-card mb-post-external-card-link';

        if (external.thumb) {
          const thumb = document.createElement('img');
          thumb.src = external.thumb;
          thumb.alt = '';
          thumb.loading = 'lazy';
          card.appendChild(thumb);
        }

        const content = document.createElement('div');
        if (external.title) {
          const title = document.createElement('div');
          title.className = 'md-typescale-title-medium';
          title.textContent = external.title;
          content.appendChild(title);
        }
        if (external.description) {
          const desc = document.createElement('div');
          desc.className = 'md-typescale-body-small';
          desc.textContent = external.description;
          content.appendChild(desc);
        }
        const uri = document.createElement('div');
        uri.className = 'md-typescale-label-small';
        uri.textContent = external.uri;
        content.appendChild(uri);

        card.appendChild(content);
        card.addEventListener('click', () => {
          embedContainer.dispatchEvent(new CustomEvent('mb-post-open-url', {
            bubbles: true,
            composed: true,
            detail: { url: external.uri },
          }));
        });
        embedContainer.appendChild(card);
      }
      break;
    }

    case 'app.bsky.embed.record': {
      const recordEmbed = embed.record?.record || embed.record;
      if (recordEmbed) {
        const card = document.createElement('div');
        card.className = 'mb-post-record-embed';
        if (recordEmbed.$type === 'app.bsky.feed.post' || recordEmbed.author) {
          card.appendChild(buildNestedPost(recordEmbed, context, t));
        } else {
          const content = document.createElement('div');
          const icon = document.createElement('md-icon');
          icon.className = 'mb-post-generic-record-icon';
          icon.textContent = ICONS.link;
          const label = document.createElement('span');
          label.className = 'md-typescale-body-small';
          label.textContent = t('post.recordEmbed');
          content.append(icon, label);
          card.appendChild(content);
        }
        embedContainer.appendChild(card);
      }
      break;
    }

    case 'app.bsky.embed.recordWithMedia': {
      const recordView = embed.record?.record || embed.record;
      const card = document.createElement('div');
      card.className = 'mb-post-record-with-media';
      if (recordView) {
        card.appendChild(buildNestedPost(recordView, context, t));
      }
      if (embed.media) {
        const mediaEmbed = document.createElement('div');
        const mediaPost = document.createElement('mb-post');
        mediaPost.classList.add('mb-post-nested');
        mediaPost.translator = t;
        mediaPost.formatters = context.formatters || {};
        mediaPost.post = { embed: embed.media, record: { text: '' } };
        mediaEmbed.appendChild(mediaPost);
        card.appendChild(mediaEmbed);
      }
      embedContainer.appendChild(card);
      break;
    }
  }

  return embedContainer;
}

function createActions(post, actions = {}, t = fallbackT, formatCompactNumber = fallbackCompactNumber, host) {
  const row = document.createElement('div');
  row.className = 'mb-post-actions';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', t('post.actionsLabel'));

  const emit = (action, detail = {}) =>
    host.dispatchEvent(new CustomEvent('mb-post-action', {
      bubbles: true,
      composed: true,
      detail: { action, post, ...detail },
    }));

  const run = async (name, detail = {}) => {
    if (typeof actions[name] !== 'function') return emit(name, detail);
    const result = await actions[name]({ post, ...detail });
    const legacyName = ({ unrepost: 'repost', unlike: 'like', unsave: 'save' })[name] || name;
    const state = ({
      repost: { reposted: true },
      unrepost: { reposted: false },
      like: { liked: true },
      unlike: { liked: false },
      save: { saved: true },
      unsave: { saved: false },
    })[name] || {};
    host.dispatchEvent(new CustomEvent(`mb-post:${legacyName}`, {
      bubbles: true,
      composed: true,
      detail: { postUri: post.uri, ...state, ...detail },
    }));
    return result;
  };

  const requestText = async (kind) => {
    if (typeof actions.requestText === 'function') return actions.requestText({ post, kind });
    emit('request-text', { kind });
    return null;
  };

  const make = (icon, key, count, opts = {}) =>
    createActionButton(icon, key, count, {
      ...opts,
      t,
      formatCompactNumber,
      iconOnly: ['bookmark', 'share'].includes(icon),
      toggle: ['repost', 'like', 'bookmark'].includes(icon),
    });

  const viewer = post.viewer || {};

  const reply = make('reply', 'post.reply', post.replyCount ?? 0);
  reply.btn.addEventListener('click', async () => {
    const text = await requestText('reply');
    if (typeof text === 'string' && text.trim()) {
      await run('reply', { text: text.trim(), reply: post.record?.reply });
    }
  });
  row.append(reply.container);

  let reposted = Boolean(viewer.repost);
  let repostUri = viewer.repost || null;
  let repostCount = post.repostCount ?? 0;
  const repost = make('repost', 'post.repost', repostCount, { filled: reposted });
  const menu = document.createElement('md-menu');
  menu.anchorElement = repost.btn;
  menu.menuCorner = 'start-start';
  menu.anchorCorner = 'end-start';
  menu.positioning = 'fixed';

  const makeMenuItem = (action, glyph, label) => {
    const el = document.createElement('md-menu-item');
    el.dataset.action = action;
    const icon = document.createElement('md-icon');
    icon.slot = 'start';
    icon.textContent = glyph;
    const headline = document.createElement('div');
    headline.slot = 'headline';
    headline.textContent = label;
    el.append(icon, headline);
    menu.append(el);
    return el;
  };

  const repostItem = makeMenuItem('repost', ICONS.repost, t('post.repost'));
  const quoteItem = makeMenuItem('quote', ICONS.quote, t('post.quote'));

  repost.btn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.open = !menu.open;
  });

  menu.addEventListener('close-menu', async (e) => {
    const action = e.detail?.itemPath?.[0]?.dataset?.action;
    try {
      if (action === 'repost') {
        repostItem.disabled = true;
        if (reposted) {
          await run('unrepost', { repostUri });
          reposted = false;
          repostUri = null;
          repostCount = Math.max(0, repostCount - 1);
        } else {
          const result = await run('repost');
          reposted = true;
          repostUri = result?.uri || null;
          repostCount += 1;
        }
        repost.update(reposted, repostCount);
        menu.open = false;
      } else if (action === 'quote') {
        const text = await requestText('quote');
        if (typeof text === 'string' && text.trim()) {
          quoteItem.disabled = true;
          await run('quote', { text: text.trim() });
          menu.open = false;
        }
      }
    } catch (error) {
      host.dispatchEvent(new CustomEvent('mb-post-error', {
        bubbles: true,
        composed: true,
        detail: { action, error, post },
      }));
    } finally {
      repostItem.disabled = false;
      quoteItem.disabled = false;
    }
  });
  row.append(menu, repost.container);

  let liked = Boolean(viewer.like);
  let likeUri = viewer.like || null;
  let likeCount = post.likeCount ?? 0;
  const like = make('like', 'post.like', likeCount, { filled: liked });
  like.btn.addEventListener('click', async () => {
    like.btn.disabled = true;
    try {
      if (liked) {
        await run('unlike', { likeUri });
        liked = false;
        likeUri = null;
        likeCount = Math.max(0, likeCount - 1);
      } else {
        const result = await run('like');
        liked = true;
        likeUri = result?.uri || null;
        likeCount += 1;
      }
      like.update(liked, likeCount);
    } catch (error) {
      host.dispatchEvent(new CustomEvent('mb-post-error', {
        bubbles: true,
        composed: true,
        detail: { action: liked ? 'unlike' : 'like', error, post },
      }));
    } finally {
      like.btn.disabled = false;
    }
  });
  row.append(like.container);

  const analytics = make('analytics', 'post.analytics', post.viewCount ?? viewer.viewCount ?? 0);
  analytics.btn.addEventListener('click', () => run('analytics'));
  row.append(analytics.container);

  let saved = Boolean(viewer.bookmarked || actions.isSaved?.({ post }));
  const save = make('bookmark', 'post.save', null, { filled: saved });
  save.btn.addEventListener('click', async () => {
    save.btn.disabled = true;
    try {
      if (saved) {
        await run('unsave');
        saved = false;
      } else {
        await run('save');
        saved = true;
      }
      save.update(saved);
    } catch (error) {
      host.dispatchEvent(new CustomEvent('mb-post-error', {
        bubbles: true,
        composed: true,
        detail: { action: saved ? 'unsave' : 'save', error, post },
      }));
    } finally {
      save.btn.disabled = false;
    }
  });
  row.append(save.container);

  const share = make('share', 'post.share', null);
  share.btn.addEventListener('click', () => {
    const handle = post.author?.handle;
    const rkey = post.uri?.split('/').pop();
    const url = handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : '';
    run('share', { url });
  });
  row.append(share.container);

  return row;
}

function createPostMeta(post, formatRelativeTime = fallbackRelativeTime) {
  const meta = document.createElement('div');
  meta.className = 'mb-post-meta';

  const timestamp = post.indexedAt || post.record?.createdAt;
  if (timestamp && !Number.isNaN(Date.parse(timestamp))) {
    const time = document.createElement('time');
    time.className = 'mb-post-time';
    time.dateTime = timestamp;
    time.textContent = formatRelativeTime(timestamp);
    meta.appendChild(time);
  }

  return meta;
}

function createClientAdapter(client) {
  return {
    reply: ({ post, text, reply }) => client.reply(post.uri, post.cid, text, reply),
    repost: ({ post }) => client.repost(post.uri, post.cid),
    unrepost: ({ repostUri }) => client.unrepost(repostUri),
    quote: ({ post, text }) => client.quote(post.uri, post.cid, text),
    like: ({ post }) => client.like(post.uri, post.cid),
    unlike: ({ likeUri }) => client.unlike(likeUri),
    isSaved: ({ post }) => client.isSaved?.(post.uri) || false,
    save: ({ post }) => client.save(post.uri, post.cid),
    unsave: ({ post }) => client.unsave(post.uri, post.cid),
  };
}

export class MbPost extends HTMLElement {
  static get observedAttributes() {
    return ['post'];
  }

  constructor() {
    super();
    this._post = null;
    this._client = null;
    this._actions = null;
    this._translator = fallbackT;
    this._formatters = {};
    this._rendered = false;
  }

  set post(value) {
    this._post = value;
    if (this._rendered) this.render();
  }
  get post() { return this._post; }

  set client(value) {
    this._client = value;
    if (this._rendered) this.render();
  }
  get client() { return this._client; }

  set actions(value) {
    this._actions = value && typeof value === 'object' ? value : null;
    if (this._rendered) this.render();
  }
  get actions() { return this._actions; }

  set translator(value) {
    this._translator = typeof value === 'function' ? value : fallbackT;
    if (this._rendered) this.render();
  }
  get translator() { return this._translator; }

  set formatters(value) {
    this._formatters = value && typeof value === 'object' ? value : {};
    if (this._rendered) this.render();
  }
  get formatters() { return this._formatters; }

  connectedCallback() {
    this._rendered = true;
    this.render();
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (name === 'post' && oldValue !== newValue) {
      try {
        this._post = JSON.parse(newValue);
      } catch {
        this._post = null;
      }
      if (this._rendered) this.render();
    }
  }

  render() {
    if (!this._post) {
      this.innerHTML = '';
      return;
    }

    const post = this._post;
    const record = post.record || {};
    const author = post.author || {};
    const isRepost = (post.reason?.$type || post.reason?.pyType) === 'app.bsky.feed.defs#reasonRepost';

    this.innerHTML = '';
    this.className = 'mb-post';

    if (isRepost && post.reason?.by) {
      const repostIndicator = document.createElement('div');
      repostIndicator.className = 'mb-post-repost-indicator';
      const icon = document.createElement('md-icon');
      icon.textContent = ICONS.repost;
      const label = document.createElement('span');
      label.textContent = this._translator('post.repostedBy', {
        name: post.reason.by.displayName || `@${post.reason.by.handle}`,
      });
      repostIndicator.append(icon, label);
      this.appendChild(repostIndicator);
    }

    const article = document.createElement('article');
    article.className = 'mb-post-article';

    const avatarCol = document.createElement('div');
    avatarCol.className = 'mb-post-avatar-column';
    avatarCol.appendChild(createAvatar(author));

    const contentCol = document.createElement('div');
    contentCol.className = 'mb-post-content-column';
    contentCol.appendChild(createAuthorLine(author, false, this._translator));

    const replyThread = createReplyThread(post.reply, this._translator);
    if (replyThread) contentCol.appendChild(replyThread);

    const postText = createPostText(record, this);
    if (postText) contentCol.appendChild(postText);

    const embed = createEmbed(post.embed || record.embed, record, {
      translator: this._translator,
      formatters: this._formatters,
    });
    if (embed) contentCol.appendChild(embed);

    if (this._actions || this._client) {
      const handlers = this._actions || createClientAdapter(this._client);
      contentCol.appendChild(createActions(
        post,
        handlers,
        this._translator,
        this._formatters.formatCompactNumber || fallbackCompactNumber,
        this,
      ));
    }

    const meta = createPostMeta(
      post,
      this._formatters.formatRelativeTime || ((value) => fallbackRelativeTime(value, this._translator)),
    );
    contentCol.appendChild(meta);

    article.append(avatarCol, contentCol);
    this.appendChild(article);
  }
}

if (!customElements.get('mb-post')) {
  customElements.define('mb-post', MbPost);
}

export default MbPost;
