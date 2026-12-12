/** What the clock-in card must enforce for an office. */
export function clockPolicy(office?: { lat: number | null; lng: number | null; radiusM: number | null; requireSelfie: boolean } | null) {
  return { geofence: !!(office && office.lat != null && office.lng != null && office.radiusM), selfie: !!office?.requireSelfie };
}
