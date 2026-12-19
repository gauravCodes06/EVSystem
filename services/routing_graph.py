"""NetworkX-backed Nagpur 6-hub logistics corridor graph and rescue route finder."""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

import networkx as nx

from ml.utils.physics import NAGPUR_HUBS, TRAFFIC_MULTIPLIERS, haversine_km, road_distance_km


def build_nagpur_graph(traffic_condition: str = "moderate") -> nx.Graph:
    """Build weighted road graph across MIHAN, Sitabuldi, Hingna MIDC, Dharampeth, Wardha Road, Mankapur."""
    g = nx.Graph()
    for hub, meta in NAGPUR_HUBS.items():
        g.add_node(hub, **meta)

    corridors = [
        ("MIHAN", "Wardha Road"),
        ("MIHAN", "Hingna MIDC"),
        ("Wardha Road", "Sitabuldi"),
        ("Wardha Road", "Dharampeth"),
        ("Hingna MIDC", "Dharampeth"),
        ("Dharampeth", "Sitabuldi"),
        ("Dharampeth", "Mankapur"),
        ("Sitabuldi", "Mankapur"),
        ("Hingna MIDC", "Mankapur"),
    ]
    t_mult = TRAFFIC_MULTIPLIERS.get(traffic_condition, 1.14)
    for a, b in corridors:
        dist_km = road_distance_km(a, b)
        avg_cong = 0.5 * (float(NAGPUR_HUBS[a]["base_congestion"]) + float(NAGPUR_HUBS[b]["base_congestion"]))
        # Weighted traversal impedance (km * traffic/congestion)
        weight = round(dist_km * t_mult * avg_cong, 3)
        g.add_edge(a, b, distance_km=dist_km, impedance=weight)
    return g


def shortest_corridor_route(
    origin_hub: str,
    destination_hub: str,
    traffic_condition: str = "moderate",
) -> Tuple[List[str], float]:
    """Return ordered hub path and total network distance_km via Dijkstra."""
    if origin_hub not in NAGPUR_HUBS or destination_hub not in NAGPUR_HUBS:
        return [origin_hub, destination_hub], road_distance_km(origin_hub, destination_hub)
    if origin_hub == destination_hub:
        return [origin_hub], 2.8

    g = build_nagpur_graph(traffic_condition=traffic_condition)
    path = nx.shortest_path(g, source=origin_hub, target=destination_hub, weight="impedance")
    total_km = sum(float(g[u][v]["distance_km"]) for u, v in zip(path[:-1], path[1:]))
    return list(path), round(total_km, 2)


def nearest_available_charger_route(
    lat: float,
    lng: float,
    stations: List[Dict[str, object]],
) -> Optional[Dict[str, object]]:
    """Find closest online station with >= 1 available bay for low-battery emergency rescue."""
    best = None
    best_km = float("inf")
    for st in stations:
        if str(st.get("status")) != "online" or int(st.get("available_ports", 0)) <= 0:
            continue
        dist_km = round(haversine_km(lat, lng, float(st["lat"]), float(st["lng"])) * 1.26, 2)
        if dist_km < best_km:
            best_km = dist_km
            best = {
                "station_code": st["code"],
                "station_name": st["name"],
                "station_hub": st["hub"],
                "station_lat": float(st["lat"]),
                "station_lng": float(st["lng"]),
                "rescue_distance_km": dist_km,
                "available_ports": int(st["available_ports"]),
                "max_power_kw": float(st["max_power_kw"]),
            }
    return best
