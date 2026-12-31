# Seeing the trip as cars

Written 31 December 2026. Moving picture of the four views:
[car-view.html](refs/mockups/car-view.html) (open it in a browser).

## How other apps do it

From search results. Most pages could not be opened from this session.

| App | What it does |
|---|---|
| Google Maps | You can swap the blue arrow for a car, and pick the type and color ([9to5Google, 2025](https://9to5google.com/2025/05/08/google-maps-car-icon-android-auto-carplay/)). In 2026 it added a 3D view that follows the car ([9to5Google, 2026](https://9to5google.com/2026/03/12/google-maps-immersive-navigation)) |
| Ride-hailing style cars | A picture seen from above glides between two positions and turns to the direction between them ([write-up](https://medium.com/@droid_singh/ubercaranimation-a-try-to-make-animation-of-cars-on-map-part-i-a080cad3ad81)) |
| Relive | Turns a finished trip into a 3D fly-through ([App Store](https://apps.apple.com/my/app/id1201703657)) |

## The four views in Buds

| View | How to get it | Code |
|---|---|---|
| Faces (default) | As before | `src/features/map/MemberMarkers.tsx` |
| Cars and scooters | Trip settings, "People on the map". Changes only your own map | `src/features/map/VehicleLayer.tsx` |
| Ride along | Long-press a person, "Ride along". For yourself: "Drive view" in the full sheet | `src/features/map/useRideAlong.ts` |
| Replay | The play button on a finished trip's map | `src/features/trips/useTripReplay.tsx` |

## Rules

- **Real positions only.** A car moves between two positions that really
  arrived. Buds never guesses ahead, so a car is a few seconds behind.
- **It follows the road.** Between two positions on their route, the car goes
  round the corner instead of across the houses (`drive.ts`).
- **Standing still, it keeps facing the same way.** A phone's compass spins.
- **On foot stays a face.** So does someone who has arrived.
- **Replay runs at one speed.** The saved path has places, not times.
- **Reduced motion:** no gliding, no moving camera, no replay button.

## Not done

- **3D buildings.** The map data has them, but drawing them costs battery.
  Measure battery on a real trip first.
- **The browser page** still shows faces.
- **Guessing ahead** so the car never waits. It would show places nobody was.

## Check on a phone

None of this has run on a phone. Look at: the car's size and direction, the
camera on bends, a low-end phone's smoothness, and battery with cars on.

Pictures come from `node scripts/render-vehicles.mjs`.
