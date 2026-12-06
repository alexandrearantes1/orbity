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
  {
    id: 'v1-pale-blue-dot',
    probeId: 'voyager-1',
    targetName: 'Earth · 40.5 AU',
    title: 'Pale Blue Dot — Family Portrait of Earth',
    dateLabel: 'Feb 14, 1990',
    credit: 'NASA / JPL Voyager 1 (PIA23645)',
    imagePath: 'flyby-photos/v1-pale-blue-dot.jpg',
    triggerJd: dateToJulianDate(new Date('1990-02-14T04:48:00Z')),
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
    title: 'Saturn & Ring System Captured by Voyager 2',
    dateLabel: 'Aug 25, 1981',
    credit: 'NASA / JPL Voyager 2 (PIA01364)',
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

  // Cassini–Huygens (Jupiter, Saturn, Titan Landing, Enceladus Plumes, The Day the Earth Smiled)
  {
    id: 'cassini-jupiter',
    probeId: 'cassini-huygens',
    targetName: 'Jupiter',
    title: 'True-Color Portrait & Great Red Spot',
    dateLabel: 'Dec 29, 2000',
    credit: 'NASA / JPL / Space Science Institute (PIA04866)',
    imagePath: 'flyby-photos/cassini-jupiter.jpg',
    triggerJd: dateToJulianDate(new Date('2000-12-30T10:05:00Z')),
  },
  {
    id: 'cassini-saturn',
    probeId: 'cassini-huygens',
    targetName: 'Saturn',
    title: 'Natural-Color Saturn & Ring Shadows',
    dateLabel: 'Oct 6, 2004',
    credit: 'NASA / JPL / Space Science Institute (PIA06193)',
    imagePath: 'flyby-photos/cassini-saturn.jpg',
    triggerJd: dateToJulianDate(new Date('2004-10-06T12:00:00Z')),
  },
  {
    id: 'cassini-titan',
    probeId: 'cassini-huygens',
    targetName: 'Titan',
    title: 'Huygens First Surface View of Titan',
    dateLabel: 'Jan 14, 2005',
    credit: 'NASA / JPL / ESA / Univ. of Arizona (PIA07232)',
    imagePath: 'flyby-photos/cassini-titan.jpg',
    triggerJd: dateToJulianDate(new Date('2005-01-14T12:38:00Z')),
  },
  {
    id: 'cassini-enceladus',
    probeId: 'cassini-huygens',
    targetName: 'Enceladus',
    title: 'Cryovolcanic Water-Ice Plumes Erupting',
    dateLabel: 'Nov 21, 2009',
    credit: 'NASA / JPL / Space Science Institute (PIA11688)',
    imagePath: 'flyby-photos/cassini-enceladus.jpg',
    triggerJd: dateToJulianDate(new Date('2009-11-21T02:10:00Z')),
  },
  {
    id: 'cassini-earth-smiled',
    probeId: 'cassini-huygens',
    targetName: 'Saturn & Earth',
    title: 'The Day the Earth Smiled — Backlit Rings',
    dateLabel: 'Jul 19, 2013',
    credit: 'NASA / JPL-Caltech / SSI (PIA17172)',
    imagePath: 'flyby-photos/cassini-earth-smiled.jpg',
    triggerJd: dateToJulianDate(new Date('2013-07-19T21:30:00Z')),
  },

  // Mariner 10 (Earth & Moon departure, Venus flyby, Mercury #1, Mercury #2)
  {
    id: 'm10-earth-moon',
    probeId: 'mariner-10',
    targetName: 'Earth & Moon',
    title: 'Earth & Moon Photomosaic on Departure',
    dateLabel: 'Nov 3, 1973',
    credit: 'NASA / JPL Mariner 10 (PIA02441)',
    imagePath: 'flyby-photos/m10-earth-moon.jpg',
    triggerJd: dateToJulianDate(new Date('1973-11-04T06:00:00Z')),
  },
  {
    id: 'm10-venus',
    probeId: 'mariner-10',
    targetName: 'Venus',
    title: 'Swirling Acid Cloud Deck During Gravity Assist',
    dateLabel: 'Feb 5, 1974',
    credit: 'NASA / JPL / Kevin Gill (PIA23791)',
    imagePath: 'flyby-photos/m10-venus.jpg',
    triggerJd: dateToJulianDate(new Date('1974-02-05T17:01:00Z')),
  },
  {
    id: 'm10-mercury-1',
    probeId: 'mariner-10',
    targetName: 'Mercury',
    title: 'First Close-Up Mosaic of Cratered Mercury',
    dateLabel: 'Mar 29, 1974',
    credit: 'NASA / JPL Mariner 10 (PIA03101)',
    imagePath: 'flyby-photos/m10-mercury-1.jpg',
    triggerJd: dateToJulianDate(new Date('1974-03-29T20:47:00Z')),
  },
  {
    id: 'm10-mercury-2',
    probeId: 'mariner-10',
    targetName: 'Mercury (South)',
    title: 'Outgoing Crescent & South Polar Plains',
    dateLabel: 'Sep 21, 1974',
    credit: 'NASA / JPL Mariner 10 (PIA02418)',
    imagePath: 'flyby-photos/m10-mercury-2.jpg',
    triggerJd: dateToJulianDate(new Date('1974-09-21T20:59:00Z')),
  },

  // Viking 1 (Mars arrival mosaic, Chryse Planitia lander, Olympus Mons)
  {
    id: 'viking1-mars',
    probeId: 'viking-1',
    targetName: 'Mars',
    title: 'Global Mars Mosaic & Valles Marineris Rift',
    dateLabel: 'Jun 19, 1976',
    credit: 'NASA / JPL / USGS Viking 1 (PIA00407)',
    imagePath: 'flyby-photos/viking1-mars.jpg',
    triggerJd: dateToJulianDate(new Date('1976-06-19T23:40:00Z')),
  },
  {
    id: 'viking1-lander',
    probeId: 'viking-1',
    targetName: 'Chryse Planitia',
    title: 'First Color Panorama from the Surface of Mars',
    dateLabel: 'Jul 20, 1976',
    credit: 'NASA / JPL Viking Lander 1 (PIA00563)',
    imagePath: 'flyby-photos/viking1-lander.jpg',
    triggerJd: dateToJulianDate(new Date('1976-07-20T11:53:00Z')),
  },
  {
    id: 'viking1-olympus',
    probeId: 'viking-1',
    targetName: 'Olympus Mons',
    title: '21 km Shield Volcano & Tharsis Caldera',
    dateLabel: 'Jun 22, 1978',
    credit: 'NASA / JPL / USGS Viking Orbiter 1 (PIA02982)',
    imagePath: 'flyby-photos/viking1-olympus.jpg',
    triggerJd: dateToJulianDate(new Date('1978-06-22T12:00:00Z')),
  },
];

export function getFlybyPhotosForProbe(probeId: BodyId): FlybyPhotoEvent[] {
  return FLYBY_PHOTOS.filter((p) => p.probeId === probeId);
}
