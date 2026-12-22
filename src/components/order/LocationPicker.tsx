"use client";

import { useEffect, useRef, useState } from "react";
import { loadLeaflet, STORE_LOCATION } from "@/lib/leaflet-loader";
import { haversineKm } from "@/lib/geo";
import { cn } from "@/lib/utils";

type LatLng = { lat: number; lng: number };

/** Drag/click-to-pin delivery location map, plus a "use my location" button.
 *  Shows live straight-line distance from the store so the fee isn't a surprise. */
export function LocationPicker({ value, onChange }: { value: LatLng | null; onChange: (v: LatLng) => void }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapObj = useRef<any>(null);
  const marker = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapRef.current || mapObj.current) return;
        const start = value ?? STORE_LOCATION;
        const map = L.map(mapRef.current).setView([start.lat, start.lng], 15);

        // OSM's public tiles need no API key (CARTO's now do).
        const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap",
          maxZoom: 19,
        }).addTo(map);

        let loaded = 0;
        let errored = 0;
        tiles.on("tileload", () => {
          loaded++;
        });
        tiles.on("tileerror", () => {
          errored++;
          if (errored > 3 && loaded === 0) setTileError(true);
        });

        const goldIcon = L.divIcon({
          className: "",
          html: '<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#C8A24C;border:2px solid #0E0B09;transform:rotate(-45deg);box-shadow:0 3px 8px rgba(0,0,0,0.4)"></div>',
          iconSize: [28, 28],
          iconAnchor: [14, 28],
        });

        const m = L.marker([start.lat, start.lng], { draggable: true, icon: goldIcon }).addTo(map);
        m.on("dragend", () => {
          const p = m.getLatLng();
          onChange({ lat: p.lat, lng: p.lng });
        });
        map.on("click", (e: any) => {
          m.setLatLng(e.latlng);
          onChange({ lat: e.latlng.lat, lng: e.latlng.lng });
        });

        mapObj.current = map;
        marker.current = m;
        setReady(true);
        if (!value) onChange(start);
      })
      .catch(() => setError("โหลดแผนที่ไม่สำเร็จ ลองรีเฟรชหน้า"));

    return () => {
      cancelled = true;
      mapObj.current?.remove();
      mapObj.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep marker in sync if value changes from outside (e.g. geolocation)
  useEffect(() => {
    if (ready && value && marker.current) {
      marker.current.setLatLng([value.lat, value.lng]);
      mapObj.current.setView([value.lat, value.lng], mapObj.current.getZoom());
    }
  }, [value, ready]);

  const useMyLocation = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("อุปกรณ์นี้ไม่รองรับ GPS");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setError("ขอตำแหน่งไม่สำเร็จ กรุณาอนุญาตการเข้าถึงตำแหน่ง");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const distanceKm = value ? haversineKm(STORE_LOCATION.lat, STORE_LOCATION.lng, value.lat, value.lng) : null;

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold-600">ปักหมุดที่จัดส่ง</p>
        <button
          type="button"
          onClick={useMyLocation}
          disabled={locating}
          className="flex items-center gap-1.5 rounded-full border border-gold-500/40 px-3 py-1 text-xs font-medium text-espresso-950 transition-colors hover:bg-cream-100 disabled:opacity-50"
        >
          {locating ? "กำลังค้นหา…" : "◎ ใช้ตำแหน่งปัจจุบัน"}
        </button>
      </div>

      <div className="relative">
        <div
          ref={mapRef}
          className={cn("mt-2 h-64 w-full overflow-hidden rounded-xl border border-gold-500/25 bg-cream-200", !ready && "animate-pulse")}
        />
        {ready && tileError && (
          <div className="pointer-events-none absolute inset-x-0 top-2 mx-auto w-fit rounded-full bg-espresso-950/90 px-3 py-1 font-mono text-[10px] text-gold-300">
            แผนที่พื้นหลังโหลดไม่ขึ้น (เครือข่ายอาจบล็อก) — ยังลากปักหมุดได้ปกติ
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-xs text-ink-500">
        <span>ลากหมุดหรือแตะแผนที่เพื่อปรับตำแหน่ง</span>
        {distanceKm != null && <span className="text-gold-600">ห่างร้าน ~{distanceKm.toFixed(1)} กม.</span>}
      </div>
      {error && <p className="mt-1 text-xs text-copper-500">{error}</p>}

      {/* manual fallback — always available in case map tiles never load on this network */}
      <details className="mt-2">
        <summary className="cursor-pointer font-mono text-[11px] text-ink-500 hover:text-espresso-950">
          หรือกรอกพิกัดเอง (lat, lng)
        </summary>
        <div className="mt-2 flex gap-2">
          <input
            type="number"
            step="any"
            placeholder="lat เช่น 13.7563"
            defaultValue={value?.lat}
            onBlur={(e) => {
              const lat = Number(e.target.value);
              if (!Number.isNaN(lat) && value) onChange({ ...value, lat });
            }}
            className="w-1/2 rounded-lg border border-gold-500/25 bg-cream-100 px-2 py-1 text-xs"
          />
          <input
            type="number"
            step="any"
            placeholder="lng เช่น 100.5018"
            defaultValue={value?.lng}
            onBlur={(e) => {
              const lng = Number(e.target.value);
              if (!Number.isNaN(lng) && value) onChange({ ...value, lng });
            }}
            className="w-1/2 rounded-lg border border-gold-500/25 bg-cream-100 px-2 py-1 text-xs"
          />
        </div>
      </details>
    </div>
  );
}
