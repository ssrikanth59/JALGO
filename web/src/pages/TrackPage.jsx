import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Search } from "lucide-react";
import { PublicLayout } from "../layouts/PublicLayout";
import { useRealtime } from "../hooks/useRealtime";
import api from "../services/api";
import { DeliveryRoute, DeliveryStatusTimeline, DriverLocationMarker, LiveTrackingMap } from "../maps/MapsComponents";
import { Button, Card, Input, StatusBadge } from "../components/ui";

export function TrackPage() {
  const { token: paramToken } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [inputToken, setInputToken] = useState(paramToken || "");

  const { data, isLoading, error } = useQuery({
    queryKey: ["track", paramToken],
    queryFn: () => api.get(`/public/track/${paramToken}`).then((r) => r.data),
    enabled: Boolean(paramToken),
    refetchInterval: 15000,
  });

  useRealtime(
    paramToken ? `/track/${paramToken}` : null,
    () => qc.invalidateQueries({ queryKey: ["track", paramToken] }),
    Boolean(paramToken)
  );

  const handleTrack = (e) => {
    e.preventDefault();
    if (inputToken.trim()) navigate(`/track/${inputToken.trim()}`);
  };

  const markers = [];
  if (data?.shop?.latitude != null && data?.shop?.longitude != null) {
    markers.push({ lat: data.shop.latitude, lng: data.shop.longitude, label: `Pickup: ${data.shop.shop_name}` });
  }
  if (data?.driver?.tracking_active && data.driver.latitude != null) {
    markers.push({ lat: data.driver.latitude, lng: data.driver.longitude, label: `Driver: ${data.driver.name}` });
  }
  if (data?.delivery_address?.latitude != null && data?.delivery_address?.longitude != null) {
    markers.push({ lat: data.delivery_address.latitude, lng: data.delivery_address.longitude, label: "Delivery Destination" });
  }

  return (
    <PublicLayout>
      <div className="max-w-4xl mx-auto px-4 py-12 space-y-6">
        <div className="text-center space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-[#1677FF]">JalGo Track</span>
          <h1 className="text-3xl font-bold text-[#082E59] dark:text-white">Track Your Water Delivery</h1>
          <p className="text-xs text-slate-500">Enter the secure tracking code shared by your water shop.</p>
        </div>

        <Card>
          <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <Input
                value={inputToken}
                onChange={(e) => setInputToken(e.target.value)}
                placeholder="Enter secure order tracking token..."
              />
            </div>
            <Button type="submit"><Search className="h-4 w-4" /> Track</Button>
          </form>
        </Card>

        {isLoading && <Card className="text-center py-8 text-sm text-slate-500">Loading real-time order status...</Card>}
        {error && <Card className="text-center py-8 text-sm text-rose-600">Tracking link not found or expired.</Card>}

        {data && (
          <div className="space-y-5">
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Order Number</p>
                  <h2 className="text-xl font-bold text-[#082E59] dark:text-white">{data.order_number}</h2>
                </div>
                <StatusBadge value={data.status} />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
                <MapPin className="h-4 w-4 text-[#1677FF] mt-0.5 shrink-0" />
                <span>{data.delivery_address?.full_address}</span>
              </div>
              {data.route && <DeliveryRoute route={data.route} />}
              {data.driver && <DriverLocationMarker driver={data.driver} />}
            </Card>

            <LiveTrackingMap markers={markers} />

            <Card className="space-y-3">
              <h3 className="text-sm font-bold text-[#082E59] dark:text-white">Delivery Timeline</h3>
              <DeliveryStatusTimeline status={data.status} history={data.timeline} />
            </Card>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
