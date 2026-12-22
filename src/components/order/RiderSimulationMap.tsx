"use client";

import { useEffect, useRef, useState } from "react";
import { loadLeaflet, STORE_LOCATION } from "@/lib/leaflet-loader";
import { haversineKm } from "@/lib/geo";
import { cn } from "@/lib/utils";

export function RiderSimulationMap({
  addressLat,
  addressLng,
  status,
  riderName,
}: {
  addressLat: number | null;
  addressLng: number | null;
  status: string;
  riderName?: string | null;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<any>(null);
  const riderMarkerObj = useRef<any>(null);
  const storeMarkerObj = useRef<any>(null);
  const destMarkerObj = useRef<any>(null);
  const polylineObj = useRef<any>(null);

  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [distance, setDistance] = useState<number | null>(null);
  const [routePoints, setRoutePoints] = useState<[number, number][]>([]);

  // Check if coordinates are the default store coordinates or null
  const isSameLocation =
    addressLat == null ||
    addressLng == null ||
    (Math.abs(addressLat - STORE_LOCATION.lat) < 0.0001 &&
      Math.abs(addressLng - STORE_LOCATION.lng) < 0.0001);

  // If same location, simulate a destination ~1.2km away so the simulation works nicely
  const destLat = isSameLocation ? (STORE_LOCATION.lat + 0.008) : addressLat!;
  const destLng = isSameLocation ? (STORE_LOCATION.lng + 0.01) : addressLng!;

  // Calculate distance
  useEffect(() => {
    const d = haversineKm(STORE_LOCATION.lat, STORE_LOCATION.lng, destLat, destLng);
    setDistance(d);
  }, [destLat, destLng]);

  // Fetch route points from OSRM (or fallback to L-shape path)
  useEffect(() => {
    let active = true;
    const url = `https://router.project-osrm.org/route/v1/driving/${STORE_LOCATION.lng},${STORE_LOCATION.lat};${destLng},${destLat}?overview=full&geometries=geojson`;

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.routes && data.routes[0]?.geometry?.coordinates) {
          const coords = data.routes[0].geometry.coordinates.map((c: any) => [c[1], c[0]] as [number, number]);
          setRoutePoints(coords);
        } else {
          throw new Error("No route geometry");
        }
      })
      .catch(() => {
        if (!active) return;
        // Fallback to grid L-shape path
        setRoutePoints([
          [STORE_LOCATION.lat, STORE_LOCATION.lng],
          [STORE_LOCATION.lat, destLng],
          [destLat, destLng],
        ]);
      });

    return () => {
      active = false;
    };
  }, [destLat, destLng]);

  // Update polyline on map when routePoints changes
  useEffect(() => {
    if (ready && polylineObj.current && routePoints.length > 0) {
      polylineObj.current.setLatLngs(routePoints);
      
      const L = (window as any).L;
      if (L && mapObj.current) {
        const bounds = L.latLngBounds(routePoints);
        mapObj.current.fitBounds(bounds, { padding: [50, 50] });
      }
    }
  }, [routePoints, ready]);

  // Handle simulation progress loop when status is DELIVERING
  useEffect(() => {
    if (status !== "DELIVERING") {
      setProgress(status === "COMPLETED" ? 100 : 0);
      return;
    }

    // DELIVERING: animate from 0 to 100 in 25 seconds, then stop
    setProgress(0);
    const intervalTime = 100; // ms
    const duration = 25000; // 25s
    const step = (intervalTime / duration) * 100;

    const t = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(t);
          return 100; // stop at destination
        }
        return prev + step;
      });
    }, intervalTime);

    return () => clearInterval(t);
  }, [status]);

  // Initialize Map
  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapRef.current || mapObj.current) return;

        // Fit map bounds to show both store and destination
        const map = L.map(mapRef.current, { zoomControl: false });
        L.control.zoom({ position: "bottomright" }).addTo(map);

        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap",
          maxZoom: 19,
        }).addTo(map);

        // Custom HTML Icons
        const storeIcon = L.divIcon({
          className: "",
          html: `
            <div class="flex flex-col items-center select-none" style="transform: translate(-50%, -100%)">
              <div class="bg-gold-500 text-espresso-950 px-2 py-0.5 rounded text-[10px] font-bold border border-espresso-900 whitespace-nowrap shadow">ร้านอาหาร</div>
              <div class="w-8 h-8 rounded-full bg-gold-600 border-2 border-espresso-950 flex items-center justify-center text-base mt-1 shadow-md animate-pulse">🐷</div>
            </div>
          `,
          iconSize: [40, 60],
          iconAnchor: [0, 0],
        });

        const destIcon = L.divIcon({
          className: "",
          html: `
            <div class="flex flex-col items-center select-none" style="transform: translate(-50%, -100%)">
              <div class="bg-espresso-950 text-gold-300 px-2 py-0.5 rounded text-[10px] font-bold border border-gold-500/50 whitespace-nowrap shadow">บ้านลูกค้า</div>
              <div class="w-8 h-8 rounded-full bg-cream-50 border-2 border-gold-600 flex items-center justify-center text-base mt-1 shadow-md">🏠</div>
            </div>
          `,
          iconSize: [40, 60],
          iconAnchor: [0, 0],
        });

        const riderIcon = L.divIcon({
          className: "",
          html: `
            <div class="flex flex-col items-center select-none" style="transform: translate(-20px, -45px)">
              <div class="bg-copper-500 text-white px-1.5 py-0.5 rounded text-[9px] font-bold whitespace-nowrap shadow border border-copper-700">
                ${riderName ?? "ไรเดอร์"}
              </div>
              <div class="w-10 h-10 rounded-full bg-copper-100 border-2 border-copper-500 flex items-center justify-center text-2xl mt-1 shadow-md">🏍️</div>
            </div>
          `,
          iconSize: [40, 65],
          iconAnchor: [0, 0],
        });

        // Add markers
        const storeMarker = L.marker([STORE_LOCATION.lat, STORE_LOCATION.lng], { icon: storeIcon }).addTo(map);
        const destMarker = L.marker([destLat, destLng], { icon: destIcon }).addTo(map);
        const riderMarker = L.marker([STORE_LOCATION.lat, STORE_LOCATION.lng], { icon: riderIcon }).addTo(map);

        // Draw dotted path line
        const polyline = L.polyline(
          [
            [STORE_LOCATION.lat, STORE_LOCATION.lng],
            [destLat, destLng],
          ],
          {
            color: "#C8A24C",
            weight: 4,
            dashArray: "10, 10",
            opacity: 0.8,
            className: "flowing-path",
          }
        ).addTo(map);

        // Zoom to fit bounds
        const bounds = L.latLngBounds([[STORE_LOCATION.lat, STORE_LOCATION.lng], [destLat, destLng]]);
        map.fitBounds(bounds, { padding: [50, 50] });

        mapObj.current = map;
        storeMarkerObj.current = storeMarker;
        destMarkerObj.current = destMarker;
        riderMarkerObj.current = riderMarker;
        polylineObj.current = polyline;

        setReady(true);
      })
      .catch((err) => console.error("โหลดแผนที่จำลองไม่สำเร็จ", err));

    return () => {
      cancelled = true;
      mapObj.current?.remove();
      mapObj.current = null;
    };
  }, [destLat, destLng, riderName]);

  // Update Rider Location based on Progress
  useEffect(() => {
    if (!ready || !riderMarkerObj.current) return;

    if (routePoints.length > 0) {
      // Get point index based on progress
      const idx = Math.min(
        Math.floor((routePoints.length - 1) * (progress / 100)),
        routePoints.length - 1
      );
      const targetPoint = routePoints[idx];
      if (targetPoint) {
        riderMarkerObj.current.setLatLng(targetPoint);
      }
    } else {
      // Fallback: Linear interpolation
      const currentLat = STORE_LOCATION.lat + (destLat - STORE_LOCATION.lat) * (progress / 100);
      const currentLng = STORE_LOCATION.lng + (destLng - STORE_LOCATION.lng) * (progress / 100);
      riderMarkerObj.current.setLatLng([currentLat, currentLng]);
    }
  }, [progress, ready, routePoints, destLat, destLng]);

  return (
    <div className="rounded-2xl border border-gold-500/25 bg-cream-50 p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-display font-medium text-espresso-950">จำลองการจัดส่งสินค้า (Live Delivery Simulator)</h3>
          <p className="text-xs text-ink-500 font-light">
            {status === "DELIVERING"
              ? `ไรเดอร์กำลังนำส่งอาหาร... (ห่างประมาณ ${distance?.toFixed(1) ?? "-"} กม.)`
              : status === "COMPLETED"
                ? "จัดส่งสำเร็จเรียบร้อยแล้ว!"
                : "กำลังจัดเตรียมสินค้าเพื่อเตรียมส่งมอบให้ไรเดอร์"}
          </p>
        </div>
        <span
          className={cn(
            "w-fit rounded-full px-2 py-0.5 text-[10px] font-mono font-bold uppercase",
            status === "DELIVERING" && "bg-amber-400/20 text-amber-700 animate-pulse",
            status === "COMPLETED" && "bg-lime-400/20 text-lime-600",
            status !== "DELIVERING" && status !== "COMPLETED" && "bg-gold-500/15 text-gold-600"
          )}
        >
          {status === "DELIVERING" ? "จัดส่งอยู่" : status === "COMPLETED" ? "จัดส่งแล้ว" : "รอจัดส่ง"}
        </span>
      </div>

      {/* Progress Bar */}
      <div className="relative h-6 bg-cream-200 rounded-full overflow-hidden flex items-center px-4 border border-gold-500/10">
        <div
          className="absolute left-0 top-0 h-full bg-gradient-to-r from-gold-500/30 to-gold-500/50 transition-all"
          style={{ width: `${progress}%` }}
        />
        <div className="relative w-full flex justify-between items-center text-[10px] font-mono text-espresso-950 font-medium">
          <span>ร้านค้า (0%)</span>
          {status === "DELIVERING" && (
            <span className="bg-espresso-950 text-gold-300 px-1.5 py-0.5 rounded text-[9px]">
              กำลังเดินทาง: {Math.round(progress)}%
            </span>
          )}
          <span>บ้านคุณ (100%)</span>
        </div>
      </div>

      {/* Map Element */}
      <div className="relative h-72 w-full overflow-hidden rounded-xl border border-gold-500/25 bg-cream-200 shadow-inner">
        <div ref={mapRef} className="h-full w-full" />
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center bg-cream-200/90 text-sm text-ink-500 animate-pulse">
            กำลังโหลดแผนที่จำลองการเดินทาง…
          </div>
        )}
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes flowingPath {
          to {
            stroke-dashoffset: -20;
          }
        }
        .flowing-path {
          stroke-dasharray: 8, 8;
          animation: flowingPath 1.2s linear infinite !important;
        }
      ` }} />
    </div>
  );
}
