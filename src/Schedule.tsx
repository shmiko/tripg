import { useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Ellipsis,
  MapPin,
  MapPinned,
  Plus,
} from 'lucide-react'
import { clock, dates, duration, formatDate, ordered, photo } from './helpers'
import { dayNames } from './demo'
import type { Trip, Activity } from './types'

export const dayTitle = (t: Trip, i: number) =>
  (t.id === 'singapore' && t.start === '2025-07-12' && dayNames[i]) ||
  t.destination

type ScheduleProps = {
  trip: Trip
  date: string
  setDay: (date: string) => void
  select: (a: Activity) => void
  edit: (a: Activity) => void
  add: (date: string) => void
  selected: string
  move: (a: Activity, date: string) => void
}
export function Days({ trip, date, setDay, move }: ScheduleProps) {
  const list = useRef<HTMLDivElement>(null)
  const days = dates(trip)
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    el?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [date, trip])
  return (
    <div className="day-strip">
      {days.length > 8 && (
        <button
          title="Earlier days"
          onClick={() => list.current?.scrollBy({ left: -200 })}
        >
          <ChevronLeft />
        </button>
      )}
      <div className="days" ref={list}>
        {days.map((d, i) => (
          <button
            key={d}
            aria-label={'Day ' + (i + 1) + ' ' + formatDate(d)}
            aria-pressed={d === date}
            onClick={() => setDay(d)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const a = trip.activities.find(
                (x) => x.id === e.dataTransfer.getData('text/plain'),
              )
              if (a) move(a, d)
            }}
          >
            {formatDate(d, { weekday: 'short' })}
            <b>{d.slice(8)}</b>
          </button>
        ))}
      </div>
      {days.length > 8 && (
        <button
          title="Later days"
          onClick={() => list.current?.scrollBy({ left: 200 })}
        >
          <ChevronRight />
        </button>
      )}
    </div>
  )
}
function overlaps(a: Activity, b: Activity) {
  const start = (s: Activity) => Date.parse(s.date + 'T' + s.time + 'Z') / 60000
  return (
    a.id !== b.id &&
    start(a) < start(b) + b.duration &&
    start(b) < start(a) + a.duration
  )
}
export function Timeline(props: ScheduleProps & { stops: Activity[] }) {
  const { trip, date, add, edit, stops, selected, select } = props
  const idx = dates(trip).indexOf(date)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!selected) list.current?.scrollTo(0, 0)
    else
      list.current
        ?.querySelector('.selected')
        ?.scrollIntoView({ block: 'nearest' })
  }, [date, selected])
  return (
    <section className="timeline panel">
      <div className="row timeline-title">
        <h2>Trip itinerary</h2>
        <button className="primary" onClick={() => add(date)}>
          <Plus /> Add stop
        </button>
      </div>
      <Days {...props} />
      <div className="day-title">
        <h3>
          <span>Day {idx + 1}</span> <i>·</i> {dayTitle(trip, idx)}
        </h3>
        <div>
          {formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}{' '}
          <i>·</i> {stops.length} {stops.length === 1 ? 'stop' : 'stops'}
        </div>
      </div>
      <div className="timeline-list" ref={list}>
        {stops.map((a, i) => (
          <article
            key={a.id}
            draggable
            onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
            className={'stop ' + (a.id === selected ? 'selected' : '')}
          >
            <button
              className="select-stop"
              onClick={() => select(a)}
              aria-pressed={a.id === selected}
            >
              <span className="stop-num">{i + 1}</span>
              {a.image ? (
                <img src={photo(a.image)} alt="" />
              ) : (
                <span className="no-photo">
                  <MapPinned />
                </span>
              )}
              <span className="stop-info">
                <span className="time">
                  {clock(a.time)} <i>·</i> <span>{duration(a.duration)}</span>
                </span>
                <strong>{a.title}</strong>
                <span className="location">
                  <MapPin />
                  {a.location || a.kind}
                </span>
                {trip.activities.some((b) => overlaps(a, b)) && (
                  <small>Time overlap</small>
                )}
              </span>
            </button>
            <button
              className="edit"
              title={'Edit ' + a.title}
              aria-label={'Edit ' + a.title}
              onClick={() => edit(a)}
            >
              <Ellipsis />
            </button>
          </article>
        ))}
        {!stops.length && (
          <button className="empty" onClick={() => add(date)}>
            <CalendarDays />
            Add the first stop for this day
          </button>
        )}
      </div>
      {stops.length > 0 && (
        <div className="total">
          <Clock3 />
          {duration(stops.reduce((sum, a) => sum + a.duration, 0))} of
          activities
        </div>
      )}
    </section>
  )
}
export function Schedule({
  trip,
  date,
  setDay,
  edit,
  add,
  move,
  selected,
  monthView,
}: ScheduleProps & { monthView: boolean }) {
  const days = dates(trip)
  const [month, setMonth] = useState(date.slice(0, 7))
  useEffect(() => setMonth(date.slice(0, 7)), [date])
  const first = month + '-01'
  const weeks = (new Date(first).getUTCDay() + 6) % 7
  const monthDays = new Date(
    Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
  ).getUTCDate()
  return (
    <div className="schedule">
      {monthView && (
        <>
          <div className="row">
            <button
              title="Previous month"
              disabled={month === trip.start.slice(0, 7)}
              onClick={() =>
                setMonth(
                  new Date(Date.parse(first) - 86400000)
                    .toISOString()
                    .slice(0, 7),
                )
              }
            >
              <ChevronLeft />
            </button>
            <h3>{formatDate(first, { month: 'long', year: 'numeric' })}</h3>
            <button
              title="Next month"
              disabled={month === trip.end.slice(0, 7)}
              onClick={() =>
                setMonth(
                  new Date(Date.parse(first) + 31 * 86400000)
                    .toISOString()
                    .slice(0, 7),
                )
              }
            >
              <ChevronRight />
            </button>
          </div>
          <div className="month">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <span key={d}>{d}</span>
            ))}
            {Array.from({ length: monthDays }, (_, i) => {
              const key = month + '-' + String(i + 1).padStart(2, '0')
              const count = trip.activities.filter((a) => a.date === key).length
              return (
                <button
                  key={key}
                  disabled={!days.includes(key)}
                  aria-pressed={key === date}
                  onClick={() => setDay(key)}
                  style={{ gridColumnStart: i === 0 ? weeks + 1 : undefined }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    const a = trip.activities.find(
                      (x) => x.id === e.dataTransfer.getData('text/plain'),
                    )
                    if (a && days.includes(key)) move(a, key)
                  }}
                >
                  {i + 1}
                  {count > 0 && <b>{count}</b>}
                </button>
              )
            })}
          </div>
        </>
      )}
      {(monthView ? [date] : days).map((d) => (
        <section key={d} className="agenda">
          <div className="row">
            <button className="agenda-date" onClick={() => setDay(d)}>
              <strong>{formatDate(d)}</strong> · Day {days.indexOf(d) + 1}
            </button>
            <button
              title={'Add stop on ' + formatDate(d)}
              onClick={() => add(d)}
            >
              <Plus />
            </button>
          </div>
          {ordered(trip.activities.filter((a) => a.date === d)).map((a) => (
            <button
              key={a.id}
              className={'event ' + (selected === a.id ? 'picked' : '')}
              onClick={() => edit(a)}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)}
            >
              <time>{clock(a.time)}</time>
              {a.title}
              <span>{duration(a.duration)}</span>
            </button>
          ))}
        </section>
      ))}
    </div>
  )
}
