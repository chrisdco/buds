import {
  carGroups,
  carMarkerLabels,
  hiddenPassengerIds,
  myCar,
  parseCars,
  unseated,
} from "@/features/event/cars";
import { makeMember } from "@/testing/fixtures";

const CARS = [
  { id: "c1", name: "Swift" },
  { id: "c2", name: "Car 2" },
];

describe("parseCars", () => {
  it("reads cars and skips junk", () => {
    expect(parseCars(CARS)).toEqual(CARS);
    expect(parseCars(null)).toEqual([]);
    expect(parseCars([null, { name: "x" }, { id: "c3", name: " " }])).toEqual([{ id: "c3", name: "Car" }]);
  });
});

describe("car groups", () => {
  const rohan = makeMember("rohan", { name: "Rohan", carId: "c1", carRole: "driver", sharing: true });
  const aisha = makeMember("aisha", { name: "Aisha", carId: "c1", carRole: "passenger", sharing: true });
  const kabir = makeMember("kabir", { name: "Kabir", carId: "c2", carRole: "passenger", sharing: true });
  const chris = makeMember("chris", { name: "Chris" });
  const watcher = makeMember("mum", { name: "Mum", role: "spectator", carId: "c1" });
  const members = [aisha, rohan, kabir, chris, watcher];
  const groups = carGroups({ cars: CARS }, members);

  it("puts the driver first and skips spectators", () => {
    expect(groups[0].riders.map((m) => m.userId)).toEqual(["rohan", "aisha"]);
    expect(groups[1].driver).toBeNull();
    expect(groups[1].riders.map((m) => m.userId)).toEqual(["kabir"]);
  });

  it("lists who isn't in a car, including people in a removed car", () => {
    const lost = makeMember("lost", { carId: "gone" });
    expect(unseated({ cars: CARS }, [...members, lost]).map((m) => m.userId)).toEqual(["chris", "lost"]);
  });

  it("labels the driver's marker and hides passengers of a sharing driver", () => {
    expect(carMarkerLabels(groups)).toEqual({ rohan: "Swift · 2" });
    expect([...hiddenPassengerIds(groups)]).toEqual(["aisha"]);
    const quietDriver = carGroups({ cars: CARS }, [{ ...rohan, sharing: false }, aisha]);
    expect(hiddenPassengerIds(quietDriver).size).toBe(0);
  });

  it("finds my car", () => {
    expect(myCar(groups, "aisha")?.name).toBe("Swift");
    expect(myCar(groups, "chris")).toBeNull();
  });
});
