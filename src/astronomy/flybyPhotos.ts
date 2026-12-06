import { dateToJulianDate } from './time';
import type { BodyId } from './types';

export interface FlybyPhotoEvent {
  id: string;
  probeId: BodyId;
  targetName: string;
  title: string;
  dateLabel: string;
  credit: string;
  imagePath: string;
  triggerJd: number;
}

export const FLYBY_PHOTOS: FlybyPhotoEvent[] = [
  // Voyager 1 (Jupiter, Saturn)
  {
    id: 'v1-jupiter',
    probeId: 'voyager-1',
    targetName: 'Jupiter',
    title: 'Great Red Spot & Turbulent South Equatorial Belt',
    dateLabel: 'Mar 5, 1979',
    credit: 'NASA / JPL Voyager 1 (PIA00014)',
    imagePath: 'flyby-photos/v1-jupiter.jpg',
    triggerJd: dateToJulianDate(new Date('1979-03-05T12:05:00Z')),
  },
  {
    id: 'v1-saturn',
    probeId: 'voyager-1',
    targetName: 'Saturn',
    title: 'Crescent Saturn & Ring Shadows Looking Back',
    dateLabel: 'Nov 12, 1980',
    credit: 'NASA / JPL Voyager 1 (PIA00335)',
    imagePath: 'flyby-photos/v1-saturn.jpg',
    triggerJd: dateToJulianDate(new Date('1980-11-12T23:46:00Z')),
  },

  // Voyager 2 (Jupiter, Saturn, Uranus, Neptune)
  {
    id: 'v2-jupiter',
    probeId: 'voyager-2',
    targetName: 'Jupiter',
    title: 'Jovian Cloud Bands & White Ovals',
    dateLabel: 'Jul 9, 1979',
    credit: 'NASA / JPL Voyager 2 (PIA01369)',
    imagePath: 'flyby-photos/v2-jupiter.jpg',
    triggerJd: dateToJulianDate(new Date('1979-07-09T22:29:00Z')),
  },
  {
    id: 'v2-saturn',
    probeId: 'voyager-2',
    targetName: 'Saturn',
    title: 'True-Color Saturn with Rhea & Dione',
    dateLabel: 'Aug 25, 1981',
    credit: 'NASA / JPL Voyager 2 (PIA00030)',
    imagePath: 'flyby-photos/v2-saturn.jpg',
    triggerJd: dateToJulianDate(new Date('1981-08-25T03:24:00Z')),
  },
  {
    id: 'v2-uranus',
    probeId: 'voyager-2',
    targetName: 'Uranus',
    title: 'Ice Giant Uranus Pale Methane Haze',
    dateLabel: 'Jan 24, 1986',
    credit: 'NASA / JPL Voyager 2 (PIA18182)',
    imagePath: 'flyby-photos/v2-uranus.jpg',
    triggerJd: dateToJulianDate(new Date('1986-01-24T17:59:00Z')),
  },
  {
    id: 'v2-neptune',
    probeId: 'voyager-2',
    targetName: 'Neptune',
    title: 'Great Dark Spot & High-Altitude Cirrus',
    dateLabel: 'Aug 25, 1989',
    credit: 'NASA / JPL Voyager 2 (PIA01492)',
    imagePath: 'flyby-photos/v2-neptune.jpg',
    triggerJd: dateToJulianDate(new Date('1989-08-25T03:56:00Z')),
  },

  // New Horizons (Jupiter, Pluto)
  {
    id: 'nh-jupiter',
    probeId: 'new-horizons',
    targetName: 'Jupiter',
    title: 'Jupiter, Galilean Moon Shadow & Io/Europa',
    dateLabel: 'Feb 28, 2007',
    credit: 'NASA / JHUAPL / SwRI LORRI (PIA09240)',
    imagePath: 'flyby-photos/nh-jupiter.jpg',
    triggerJd: dateToJulianDate(new Date('2007-02-28T05:43:00Z')),
  },
  {
    id: 'nh-pluto',
    probeId: 'new-horizons',
    targetName: 'Pluto',
    title: 'Sputnik Planitia Heart & Complex Terrains',
    dateLabel: 'Jul 14, 2015',
    credit: 'NASA / JHUAPL / SwRI MVIC (PIA19952)',
    imagePath: 'flyby-photos/nh-pluto.jpg',
    triggerJd: dateToJulianDate(new Date('2015-07-14T11:49:00Z')),
  },

  // Parker Solar Probe (Strictly 1 Mercury, 1 Venus, 1 Sun)
  {
    id: 'psp-mercury',
    probeId: 'parker-solar-probe',
    targetName: 'Mercury',
    title: 'Coronal Streamer Over the Sun with Mercury',
    dateLabel: 'Nov 8, 2018',
    credit: 'NASA / GSFC / NRL WISPR (SVS 13113)',
    imagePath: 'flyby-photos/psp-mercury.jpg',
    triggerJd: dateToJulianDate(new Date('2018-11-08T06:12:00Z')),
  },
  {
    id: 'psp-venus',
    probeId: 'parker-solar-probe',
    targetName: 'Venus',
    title: 'Thermal Glow of Venus Nightside Surface Through Clouds',
    dateLabel: 'Feb 20, 2021',
    credit: 'NASA / JHUAPL / NRL WISPR (SVS 14095)',
    imagePath: 'flyby-photos/psp-venus.jpg',
    triggerJd: dateToJulianDate(new Date('2021-02-20T20:05:00Z')),
  },
  {
    id: 'psp-sun',
    probeId: 'parker-solar-probe',
    targetName: 'Sun',
    title: 'Closest Images Ever Taken Inside the Solar Corona',
    dateLabel: 'Dec 24, 2024',
    credit: 'NASA / JHUAPL / NRL WISPR (SVS 14865)',
    imagePath: 'flyby-photos/psp-sun.jpg',
    triggerJd: dateToJulianDate(new Date('2024-12-24T11:53:00Z')),
  },
];

export function getFlybyPhotosForProbe(probeId: BodyId): FlybyPhotoEvent[] {
  return FLYBY_PHOTOS.filter((p) => p.probeId === probeId);
}
