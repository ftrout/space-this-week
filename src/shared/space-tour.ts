// The guided tour of the space weather page: 4 to 7 stops built from the
// week's eruptions, the Kp index and the visitor's place. Pure: anything that
// depends on the visitor (units, time zone) is passed in.
import {
  AURORA_ANSWER,
  auroraEdgeCity,
  auroraReason,
  type AuroraFormat,
  type AuroraOutlook,
} from './aurora.ts';
import {
  cmeWidthAtEarth,
  earthsInARow,
  lightTime,
  plainDuration,
  sunToEarthTime,
  tripAtSpeed,
} from './compare.ts';
import { canDraw, eruptionTimeAtAu, SHOWN_AT_AU } from './cme-motion.ts';
import { AU_KM } from './constants.ts';
import {
  findSpaceSuperlatives,
  formatKp,
  kpWords,
  latestMeasured,
  peakMeasured,
  SPACE_SUPERLATIVE_LABEL,
  upcomingArrivals,
} from './space-weather.ts';
import type { TourStop } from './tour.ts';
import type { CmeData, Eruption, KpData } from './types.ts';

export interface SpaceTourFormat extends AuroraFormat {
  /** "673 km/s" in the visitor's units. */
  speed(kms: number): string;
  /** "Dec 5" in the visitor's time zone. */
  day(iso: string): string;
  /** "Monday" in the visitor's time zone. */
  weekday(iso: string): string;
}

export interface SpaceTourInput {
  kp: KpData | null;
  cme: CmeData | null;
  placeName: string;
  outlook: AuroraOutlook | null;
}

/** A moment when an eruption's shell is well clear of the Sun and easy to see. */
const inFlight = (e: Eruption): number | null => eruptionTimeAtAu(e, SHOWN_AT_AU);

const drawn = canDraw;

export function buildSpaceTour(
  input: SpaceTourInput,
  fmt: SpaceTourFormat,
  nowMs: number,
): TourStop[] {
  const { kp, cme, placeName, outlook } = input;
  const stops: TourStop[] = [];
  const eruptions = cme?.eruptions ?? [];
  const featured = new Set<string>();

  if (cme) {
    const n = eruptions.length;
    stops.push({
      id: 'overview',
      label: 'This week on the Sun',
      caption:
        n === 0
          ? 'No eruptions have left the Sun in the past 7 days. That happens: the Sun runs through quiet and busy spells over an 11-year cycle.'
          : `The Sun threw off ${n} ${n === 1 ? 'cloud' : 'clouds'} of hot gas in the past 7 days. Each shell is one of them, pointing the way it was measured. Earth is the dot on the ring, 150 million km out.`,
      focusId: null,
      timeMs: nowMs,
      view: 'sun',
    });

    const { fastest, widest } = findSpaceSuperlatives(eruptions);
    if (fastest?.speedKms) {
      stops.push({
        id: 'fastest',
        label: SPACE_SUPERLATIVE_LABEL.fastest,
        caption:
          `The fastest left on ${fmt.day(fastest.startAt)} at ${fmt.speed(fastest.speedKms)}. ` +
          `That pace would take you from ${tripAtSpeed(fastest.speedKms).text}, and from the Sun to Earth in ${sunToEarthTime(fastest.speedKms).text}.`,
        focusId: drawn(fastest) ? fastest.id : null,
        timeMs: inFlight(fastest),
        view: 'sun',
      });
      featured.add(fastest.id);
    }

    const due = upcomingArrivals(eruptions, nowMs)[0];
    if (due) {
      const trip = plainDuration(
        (Date.parse(due.earthArrivalAt!) - Date.parse(due.startAt)) / 1000,
      );
      const how =
        due.earth === 'direct' ? 'reaching Earth' : 'brushing past Earth, not hitting it squarely,';
      stops.push({
        id: 'earthbound',
        label: 'Heading our way',
        caption:
          `NASA\u2019s model has this one ${how} around ${fmt.weekday(due.earthArrivalAt!)}, ${trip} after it left the Sun. ` +
          `Light makes the same trip in ${Math.round(lightTime(AU_KM).seconds / 60)} minutes. Arrivals like this are what push the Kp index up.`,
        focusId: drawn(due) ? due.id : null,
        timeMs: Date.parse(due.earthArrivalAt!),
        view: 'sun',
      });
      featured.add(due.id);
    } else if (n > 0) {
      stops.push({
        id: 'earthbound',
        label: 'Heading our way',
        caption:
          'None of them is expected to reach Earth in the coming days. Most eruptions miss: seen from the Sun, Earth is a very small target.',
        focusId: null,
        timeMs: nowMs,
        view: 'sun',
      });
    }

    const toMars = eruptions.find(
      (e) => !featured.has(e.id) && e.earth === 'none' && e.reaches.some((r) => r.place === 'Mars'),
    );
    if (toMars) {
      const mars = toMars.reaches.find((r) => r.place === 'Mars')!;
      stops.push({
        id: 'elsewhere',
        label: 'Not aimed at us',
        caption: `This one misses Earth. NASA\u2019s model has it reaching Mars instead on ${fmt.day(mars.arrivalAt)}, ${plainDuration((Date.parse(mars.arrivalAt) - Date.parse(toMars.startAt)) / 1000)} after it left the Sun.`,
        focusId: drawn(toMars) ? toMars.id : null,
        timeMs: inFlight(toMars),
        view: 'sun',
      });
    } else if (widest?.halfAngleDeg && !featured.has(widest.id)) {
      stops.push({
        id: 'widest',
        label: SPACE_SUPERLATIVE_LABEL.widest,
        caption: `The widest was a cone ${Math.round(widest.halfAngleDeg * 2)}\u00b0 across. By the time a cloud like that is as far from the Sun as Earth is, it spans ${cmeWidthAtEarth(widest.halfAngleDeg).text}.`,
        focusId: drawn(widest) ? widest.id : null,
        timeMs: inFlight(widest),
        view: 'sun',
      });
    }
  }

  const now = kp && latestMeasured(kp.readings);
  if (kp && now) {
    stops.push({
      id: 'kp-now',
      label: 'Earth right now',
      caption:
        `Earth\u2019s magnetic field is ${kpWords(now.kp)}: Kp ${formatKp(now.kp)} on a scale of 0 to 9. ` +
        `The bright band is the aurora zone at that level. Its edge is ${auroraEdgeCity(now.kp)}.`,
      focusId: null,
      timeMs: Date.parse(now.at),
      view: 'aurora',
    });
    // With no eruptions to show, the week's Kp record carries a stop instead.
    const peak = peakMeasured(kp.readings);
    if (!cme && peak) {
      stops.push({
        id: 'kp-peak',
        label: 'Highest this week',
        caption: `The week\u2019s highest measured Kp was ${formatKp(peak.kp)}, on ${fmt.weekday(peak.at)}: ${kpWords(peak.kp)}. A geomagnetic storm starts at Kp 5.`,
        focusId: null,
        timeMs: Date.parse(peak.at),
        view: 'aurora',
      });
    }
  }

  if (kp && outlook) {
    const answer = AURORA_ANSWER[outlook.level];
    stops.push({
      id: 'tonight',
      label: `Aurora tonight \u00b7 ${placeName}`,
      caption: `${answer}. ${auroraReason(outlook, placeName, fmt)}`,
      focusId: null,
      timeMs: outlook.peak ? Date.parse(outlook.peak.at) : null,
      view: 'aurora',
    });
  }

  if (stops.length === 0) return [];
  // When only part of the data has arrived (or the week was quiet), facts
  // that need no data make up the numbers: a tour has at least 4 stops.
  const fillers: TourStop[] = [];
  if (cme) {
    fillers.push(
      {
        id: 'light',
        label: 'Sun to Earth',
        caption: `Light from the Sun reaches Earth in ${Math.round(lightTime(AU_KM).seconds / 60)} minutes. A cloud leaving the Sun at ${fmt.speed(1000)} would take ${sunToEarthTime(1000).text} to cross the same gap.`,
        focusId: null,
        timeMs: nowMs,
        view: 'sun',
      },
      {
        id: 'scale',
        label: 'Not to scale',
        caption: `The Sun and Earth are drawn far larger than life so you can see them. It would take about ${(Math.round(earthsInARow(AU_KM) / 100) * 100).toLocaleString('en-US')} Earths side by side to reach the Sun.`,
        focusId: null,
        timeMs: nowMs,
        view: 'sun',
      },
    );
  }
  if (kp) {
    fillers.push({
      id: 'kp-scale',
      label: 'The Kp index',
      caption:
        'Kp says how strongly Earth\u2019s magnetic field is being shaken, on a scale of 0 to 9, for each 3 hours. The higher it goes, the farther from the poles an aurora can be seen. A geomagnetic storm starts at Kp 5.',
      focusId: null,
      timeMs: null,
      view: 'aurora',
    });
  }
  for (const filler of fillers) if (stops.length < 3) stops.push(filler);

  stops.push({
    id: 'handoff',
    label: 'Your turn',
    caption:
      'Drag to look around, press play to watch the week, switch between the two views, or change the place to anywhere on Earth.',
    focusId: null,
    timeMs: null,
  });
  return stops;
}
