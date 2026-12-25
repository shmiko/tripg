export interface Activity {
  id: string
  date: string
  time: string
  duration: number
  title: string
  location: string
  lat: number | null
  lng: number | null
  notes: string
  image: string
  kind: string
}
export interface Trip {
  id: string
  title: string
  destination: string
  start: string
  end: string
  travellers: number
  activities: Activity[]
  archived?: boolean
  checklist?: Task[]
  savedPlaces?: Place[]
  /** A cover photo chosen by hand. */
  image?: string
}

export type Task = { id: string; title: string; done: boolean }
export type Place = Omit<Activity, 'date' | 'time'>
