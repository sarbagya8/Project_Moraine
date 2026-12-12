export function fixture() {
  const ago = (seconds) => new Date(Date.now() - seconds * 1000).toISOString();
  const freshness = {
    locationSeconds: 120,
    readingSeconds: 300,
    deviceOnlineSeconds: 120,
    deviceOfflineSeconds: 600,
  };
  const trekkers = ["Mira Test", "Rowan Sample", "Alex Example", "Sam Fixture"].map((name, i) => {
    const id = "TRK-TEST-00" + i,
      ageSeconds = i === 1 ? 900 : 38;
    const device = {
      id: "ARGUS-TEST-00" + i,
      trekkerId: id,
      trekkerName: name,
      isActive: true,
      lastSeenAt: ago(ageSeconds),
    };
    const latestLocation =
      i === 2
        ? null
        : {
            latitude: 27.805 + i * 0.007,
            longitude: 86.71 + i * 0.009,
            accuracyMeters: 32,
            capturedAt: ago(ageSeconds),
            ageSeconds,
          };
    const readingHistory = Array.from({ length: 10 }, (_, j) => ({
      deviceId: device.id,
      sensorState: j === 5 ? "invalid" : "valid",
      heartRate: j === 5 ? null : 82 + (j % 4),
      spo2: j === 5 ? null : 97 - (j % 2),
      capturedAt: ago(ageSeconds + j * 32),
      ageSeconds: ageSeconds + j * 32,
      temperature: null,
      altitude: null,
    }));
    return {
      id,
      name,
      route: "Khumbu · Test route",
      isActive: true,
      device,
      latestLocation,
      latestReading: readingHistory[0],
      readingHistory,
      symptoms: [],
      latestSymptom: null,
    };
  });
  const emergencies = trekkers.slice(0, 3).map((t, i) => ({
    id: "ca5e000" + i + "-0000-4000-8000-000000000001",
    trekkerId: t.id,
    trekkerName: t.name,
    route: t.route,
    source: i ? "web_button" : "physical_button",
    deviceId: t.device.id,
    status: i === 1 ? "acknowledged" : "new",
    notificationStatus: ["accepted", "failed", "pending"][i],
    push: { attempted: 3, accepted: [3, 2, null][i] },
    locationCapturedAt: t.latestLocation?.capturedAt ?? null,
    latitude: t.latestLocation?.latitude ?? null,
    longitude: t.latestLocation?.longitude ?? null,
    locationIsStale: !!i,
    readingIsStale: i === 1,
    readingCapturedAt: t.latestReading.capturedAt,
    createdAt: ago(400 + i * 720),
    sensorState: "valid",
    heartRate: 84,
    spo2: 97,
  }));
  const shared = {
    generatedAt: ago(1),
    freshness,
    hardwareSchemaReady: true,
    healthProfileSchemaReady: true,
  };
  const notificationAttempts = emergencies.map((e) => ({
    id: e.id,
    sosEventId: e.id,
    trekkerId: e.trekkerId,
    provider: "whatsapp_demo",
    recipient: "Test recipient",
    status: e.notificationStatus,
    createdAt: e.createdAt,
  }));
  return {
    authority: {
      ...shared,
      trekkers,
      devices: trekkers.map((t) => t.device),
      emergencies,
      notificationAttempts,
    },
    trekker: {
      ...shared,
      ...trekkers[0],
      trekker: trekkers[0],
      routeCoordinates: [],
      emergencies: [],
    },
  };
}
