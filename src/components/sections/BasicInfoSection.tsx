import { Icon } from '../Icon';
import type { Show } from '../../types';
import { normaliseShowTime } from '../../utils/readShowStart';
import { socialLink } from '../../utils/social';
import { VENUE_SOCIAL_UNREAD, unreadVenueSocial, venueHandle } from '../../utils/socialPost';

interface BasicInfoSectionProps {
  show: Show;
  onChange: (updates: Partial<Show>) => void;
}

export function BasicInfoSection({ show, onChange }: BasicInfoSectionProps) {
  // Read the way the post reads it, so what is shown here is what gets tagged.
  const venueSocial = show.venueSocial ?? '';
  const venueTag = venueHandle(show);
  const venueProfile = venueTag ? socialLink(venueSocial) : null;
  const venueUnread = unreadVenueSocial(show) !== null;
  return (
    <div className="section-body section-body--grid">
      {/* Shows get moved. The date was previously only settable when the show
          was created, leaving no way to reschedule one. */}
      <label className="section-field">
        <span className="section-field__label">Date</span>
        <input
          className="section-field__input"
          type="date"
          value={show.date}
          onChange={(e) => onChange({ date: e.target.value })}
        />
      </label>
      <label className="section-field">
        <span className="section-field__label">Show Time</span>
        {/* Typed freely, stored as a clock time. "Doors 8:30 Show 9" is how a
            run sheet says it, and it used to be stored verbatim — which reads
            back as no time at all to everything downstream, so the timeline
            drew nothing and the generator refused to run. Tidied on the way
            out of the field rather than as you type, so the caret doesn't jump
            around mid-word. */}
        <input
          className="section-field__input"
          value={show.time}
          onChange={(e) => onChange({ time: e.target.value })}
          onBlur={(e) => {
            const tidy = normaliseShowTime(e.target.value);
            if (tidy && tidy !== e.target.value) onChange({ time: tidy });
          }}
          placeholder="e.g. 8:00 PM, or doors 8:30 show 9"
        />
      </label>
      <label className="section-field">
        <span className="section-field__label">Location</span>
        <input
          className="section-field__input"
          value={show.location}
          onChange={(e) => onChange({ location: e.target.value })}
          placeholder="Address or city"
        />
      </label>
      <label className="section-field">
        <span className="section-field__label">Venue Name</span>
        <input
          className="section-field__input"
          value={show.venueName}
          onChange={(e) => onChange({ venueName: e.target.value })}
          placeholder="Venue name"
        />
      </label>
      {/* Beside the venue name, because Post copy tags the room from here.
          The link and the note sit outside the label, so the field is called
          "Venue Instagram" and nothing more, and the note is read out as it
          appears and again as the field's description. */}
      <div className="section-field">
        <label className="section-field__control">
          <span className="section-field__label">Venue Instagram</span>
          <input
            className="section-field__input"
            value={venueSocial}
            // Cleared means none, stored the way a show without one always was.
            onChange={(e) => onChange({ venueSocial: e.target.value || undefined })}
            onBlur={(e) => {
              const tidy = e.target.value.trim();
              if (tidy !== e.target.value) onChange({ venueSocial: tidy || undefined });
            }}
            placeholder="@venue, or paste their profile link"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="venue-social-note"
          />
        </label>
        {venueTag && venueProfile && (
          <a
            href={venueProfile}
            target="_blank"
            rel="noopener noreferrer"
            className="section-field__link"
          >
            <Icon name="external" size={14} /> Open {venueTag}
          </a>
        )}
        {/* Always here, and filled when there is something to say: a status
            that arrives already filled is not read out. */}
        <div role="status" id="venue-social-note">
          {venueUnread && <span className="section-field__note">{VENUE_SOCIAL_UNREAD}</span>}
        </div>
      </div>
      <label className="section-field section-field--full">
        <span className="section-field__label">Ticket Link</span>
        <input
          className="section-field__input"
          value={show.ticketLink || ''}
          onChange={(e) => onChange({ ticketLink: e.target.value })}
          placeholder="https://..."
          type="url"
        />
        {show.ticketLink && (
          <a
            href={show.ticketLink}
            target="_blank"
            rel="noopener noreferrer"
            className="section-field__link"
          >
            <Icon name="external" size={14} /> Open ticket page
          </a>
        )}
      </label>
    </div>
  );
}
