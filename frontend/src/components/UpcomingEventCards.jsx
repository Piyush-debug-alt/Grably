import { Link } from 'react-router-dom';
import { formatDate } from '../api';
import { Icon } from '../Icons';

export function EventCard({ event, status, showSeats = true, children }) {
  return <article className="panel event-card upcoming-event-card">
      <div className="upcoming-event-heading">
        <span className="upcoming-event-icon"><Icon name="calendar" size={20} /></span>
        <h3>{event.name}</h3>
      </div>
      <p className="event-date"><time dateTime={event.startsAt}>{formatDate(event.startsAt)}</time></p>
      <p className="with-icon muted"><Icon name="location" size={16} /> {event.area}</p>
      <div className="upcoming-event-footer">
        <span>{showSeats && event.remainingSeats > 0
          ? event.remainingSeats + (event.remainingSeats === 1 ? ' seat left' : ' seats left')
          : status || 'Fully booked'}</span>
        <Link className="button secondary" to={'/events/' + event.id} aria-label={'View event: ' + event.name}>View event</Link>
      </div>
    {children}
  </article>;
}

export function UpcomingEventCards({ events }) {
  return <div className="upcoming-event-grid">
    {events.map(event => <EventCard event={event} key={event.id} />)}
  </div>;
}
