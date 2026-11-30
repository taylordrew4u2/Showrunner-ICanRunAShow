import { useMemo, useState } from 'react';
import type { Show } from '../types';
import { buildSocialPost, type SocialPost } from '../utils/socialPost';
import { Modal } from './Modal';
import { Icon } from './Icon';
import { copyText } from '../coproducer/gates';
import { useReview } from '../coproducer/ReviewContext';
import { AskButton } from './coproducer/AskButton';
import './AnnouncePost.css';

interface AnnouncePostProps {
  show: Show;
  onClose: () => void;
}

type Copied = 'none' | 'post' | 'tags' | 'failed';

/**
 * What to say about a venue the post does not tag, or null when there is
 * nothing to say. Told apart: nothing saved, and something saved that does
 * not read as a handle, so nobody is sent to add what they already typed.
 */
function untaggedVenueNote(post: SocialPost): string | null {
  if (post.unreadVenueSocial) {
    return `The venue's Instagram, “${post.unreadVenueSocial}”, doesn't read as a handle or a profile link — it is left out until you fix it beside the venue name in Basic Info.`;
  }
  if (post.untaggedVenue) {
    return `No Instagram saved for the venue, ${post.untaggedVenue} — it won't be tagged until you add one beside the venue name in Basic Info.`;
  }
  return null;
}

/**
 * The announcement, written from the booking.
 *
 * Composing one by hand means retyping what the app already knows and then
 * hunting every handle so nobody is left untagged — and the person who gets
 * missed is always the one who notices. Everything here comes off the show
 * record, so it cannot drift out of date, and it stays editable text because
 * the caption is the producer's voice, not the app's.
 */
export function AnnouncePost({ show, onClose }: AnnouncePostProps) {
  const post = useMemo(() => buildSocialPost(show), [show]);
  const venueNote = untaggedVenueNote(post);
  const [text, setText] = useState(post.text);
  const [copied, setCopied] = useState<Copied>('none');
  const review = useReview();

  async function copy(what: Exclude<Copied, 'none' | 'failed'>, value: string) {
    try {
      await copyText(value);
      setCopied(what);
    } catch {
      // Clipboard access is refused in plenty of ordinary situations — an
      // insecure origin, a locked-down browser. Say so rather than silently
      // doing nothing; the text is right there to select by hand.
      setCopied('failed');
    }
    setTimeout(() => setCopied('none'), 2500);
  }

  return (
    <Modal onClose={onClose} labelledBy="announce-post-title">
      <div className="announce">
        <div className="announce__head">
          <h2 id="announce-post-title" className="announce__title">
            Post copy
          </h2>
          <p className="announce__sub">
            The bill, the details and every handle — ready to paste.
          </p>
        </div>

        <textarea
          className="announce__text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={12}
          spellCheck
          aria-label="Post caption"
        />

        {/* Said, so a guest missing from the caption reads as the app keeping
            the secret rather than as someone the post forgot. */}
        {post.withheld.length > 0 && (
          <p className="announce__withheld">
            <Icon name="lock" size={14} aria-hidden />
            <span>
              Left off as {post.withheld.length === 1 ? 'a surprise guest' : 'surprise guests'}:{' '}
              {post.withheld.join(', ')}.
            </span>
          </p>
        )}

        {/* One note for everything untagged. The venue is said apart from the
            people: its handle is typed beside the venue name, not on a profile.
            One that is saved but can't be read is said as that, so nobody is
            sent to add what they have already typed. */}
        {(post.untagged.length > 0 || venueNote) && (
          <p className="announce__missing">
            <Icon name="alert" size={14} aria-hidden />
            <span>
              {post.untagged.length > 0 && (
                <>
                  No handle saved for {post.untagged.join(', ')} — they won't be tagged until you
                  add one to their profile, or beside a host's name.
                </>
              )}
              {post.untagged.length > 0 && venueNote && ' '}
              {venueNote}
            </span>
          </p>
        )}

        <div className="announce__actions">
          <button className="btn btn--ghost" onClick={onClose}>
            Close
          </button>
          {review.active ? (
            <>
              {/* Asked for exactly as it stands: the owner sees this text in full. */}
              {post.tags.length > 0 && (
                <AskButton kind="share" action={{ type: 'copy-text', source: 'announce-tags', showId: show.id, text: post.tags.join(' ') }} className="btn btn--secondary">
                  {`Copy tags (${post.tags.length})`}
                </AskButton>
              )}
              <AskButton kind="share" action={{ type: 'copy-text', source: 'announce-post', showId: show.id, text }} className="btn btn--primary">
                Copy everything
              </AskButton>
            </>
          ) : (
            <>
              <button
                className="btn btn--secondary"
                disabled={post.tags.length === 0}
                onClick={() => copy('tags', post.tags.join(' '))}
                title="Just the handles, for a first comment"
              >
                {copied === 'tags' ? 'Copied' : `Copy tags (${post.tags.length})`}
              </button>
              <button className="btn btn--primary" onClick={() => copy('post', text)}>
                {copied === 'post' ? 'Copied' : 'Copy everything'}
              </button>
            </>
          )}
        </div>

        {copied === 'failed' && (
          <p className="announce__failed" role="status">
            Couldn't reach the clipboard — select the text above and copy it.
          </p>
        )}
      </div>
    </Modal>
  );
}
