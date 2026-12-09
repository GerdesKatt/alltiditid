import test from 'node:test';
import assert from 'node:assert/strict';
import { announcementNotes, expectedIso } from '../lib/trainNotes.mjs';
import { missingTrains, trainJourney } from '../lib/trains.mjs';

const base = { AdvertisedTrainIdent: '8711', LocationSignature: 'Lu', Advertised: true, AdvertisedTimeAtLocation: '2026-12-09T10:00:00.000+01:00' };

test('ersättningsbuss: TypeOfTraffic Buss, inte Tåg', () => {
  assert.equal(announcementNotes({ ...base, TypeOfTraffic: [{ Code: 'BUS', Description: 'Buss' }] }).bus, 'buss');
  assert.equal(announcementNotes({ ...base, TypeOfTraffic: [{ Description: 'Taxi' }] }).bus, 'taxi');
  assert.equal(announcementNotes({ ...base, TypeOfTraffic: [{ Description: 'Tåg' }] }).bus, '');
  assert.equal(announcementNotes({ ...base, TypeOfTraffic: [{ Description: 'Pendeltåg' }] }).bus, '');
  assert.deepEqual(announcementNotes({ ...base, TypeOfTraffic: [{ Description: 'Buss' }] }).texts, ['Ersättningsbuss, inte tåg']);
});

test('påstigning och avstigning ej tillåten, åt rätt håll', () => {
  const dep = announcementNotes({ ...base, ActivityType: 'Avgang', OtherInformation: [{ Description: 'Påstigning ej tillåten' }] });
  assert.ok(dep.noBoarding);
  assert.deepEqual(dep.texts, ['Påstigning ej tillåten']);
  const arr = announcementNotes({ ...base, ActivityType: 'Ankomst', OtherInformation: [{ Description: 'Endast påstigning' }] });
  assert.ok(arr.noAlighting);
  assert.deepEqual(arr.texts, ['Avstigning ej tillåten']);
  assert.ok(!announcementNotes({ ...base, OtherInformation: [{ Description: 'Bistro ombord' }] }).noBoarding);
});

test('planerad ny tid gäller bara utan prognos och när den är giltig', () => {
  const planned = { ...base, PlannedEstimatedTimeAtLocation: '2026-12-09T10:15:00.000+01:00', PlannedEstimatedTimeAtLocationIsValid: true };
  assert.equal(announcementNotes(planned).planned, '2026-12-09T10:15');
  assert.equal(expectedIso(planned), planned.PlannedEstimatedTimeAtLocation);
  assert.equal(announcementNotes({ ...planned, PlannedEstimatedTimeAtLocationIsValid: false }).planned, '');
  assert.equal(announcementNotes({ ...planned, EstimatedTimeAtLocation: '2026-12-09T10:20:00.000+01:00' }).planned, '');
  assert.equal(expectedIso({ ...planned, EstimatedTimeAtLocation: 'x' }), 'x');
});

test('tavlans saknade tåg: buss utan spår, planerad tid som försening', () => {
  const [row] = missingTrains({
    announcements: [
      { ...base, ActivityType: 'Avgang', TrackAtLocation: '2', TypeOfTraffic: [{ Description: 'Buss' }], PlannedEstimatedTimeAtLocation: '2026-12-09T10:15:00.000+01:00', PlannedEstimatedTimeAtLocationIsValid: true },
    ],
    known: [],
    direction: 'departures',
    nowLocal: '2026-12-09T09:30',
    nameOf: (s) => s,
    tvStation: 'Lund C',
  });
  assert.equal(row.track, '');
  assert.ok(row.replacementBus);
  assert.match(row.deviation, /^Ersättningsbuss, inte tåg • Planerad ny tid/);
  assert.equal(row._offsetMin, 15);
});

test('hela resan: flaggor per station', () => {
  const j = trainJourney(
    [{ ...base, ActivityType: 'Avgang', OtherInformation: [{ Description: 'Påstigning ej tillåten' }], TypeOfTraffic: [{ Description: 'Buss' }] }],
    (s) => s,
    '2026-12-09T09:30'
  );
  assert.equal(j.stops[0].bus, 'buss');
  assert.ok(j.stops[0].noBoarding);
  assert.ok(j.stops[0].deviation.includes('Påstigning ej tillåten'));
});
