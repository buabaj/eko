from __future__ import annotations

import numpy as np

EKO_CLASSES = [
    "vehicle",
    "motorcycle",
    "truck",
    # Drones and helicopters merged: AudioSet cannot separate them and the
    # model score fight hurt accuracy. The DSP assigns a drone-like /
    # helo-like subtype from rotor harmonics instead.
    "rotorcraft",
    # Sirens and alarms merged for the same reason.
    "alarm",
    "footsteps",
    "shouting",
    "construction",
    "gunshot",
    "unknown-anomaly",
]

# AudioSet display_name -> EKO class. Curated against the official
# yamnet_class_map.csv (521 classes).
AUDIOSET_TO_EKO: dict[str, str] = {
    # Ground vehicles
    "Vehicle": "vehicle",
    "Car": "vehicle",
    "Car passing by": "vehicle",
    "Race car, auto racing": "vehicle",
    "Motor vehicle (road)": "vehicle",
    "Traffic noise, roadway noise": "vehicle",
    "Vehicle horn, car horn, honking": "vehicle",
    "Accelerating, revving, vroom": "vehicle",
    "Tire squeal": "vehicle",
    "Skidding": "vehicle",
    "Bus": "vehicle",
    "Engine": "vehicle",
    "Medium engine (mid frequency)": "vehicle",
    "Engine starting": "vehicle",
    "Idling": "vehicle",
    "Motorcycle": "motorcycle",
    "Truck": "truck",
    "Air horn, truck horn": "truck",
    "Heavy engine (low frequency)": "truck",
    # Rotorcraft (helicopters + drone proxies — AudioSet has no drone class;
    # the DSP rotor-band score distinguishes the subtype)
    "Helicopter": "rotorcraft",
    "Aircraft": "rotorcraft",
    "Aircraft engine": "rotorcraft",
    "Fixed-wing aircraft, airplane": "rotorcraft",
    "Jet engine": "rotorcraft",
    "Propeller, airscrew": "rotorcraft",
    "Buzz": "rotorcraft",
    "Light engine (high frequency)": "rotorcraft",
    # Sirens + alarms
    "Siren": "alarm",
    "Police car (siren)": "alarm",
    "Ambulance (siren)": "alarm",
    "Fire engine, fire truck (siren)": "alarm",
    "Civil defense siren": "alarm",
    "Emergency vehicle": "alarm",
    "Alarm": "alarm",
    "Car alarm": "alarm",
    "Alarm clock": "alarm",
    "Smoke detector, smoke alarm": "alarm",
    "Fire alarm": "alarm",
    "Buzzer": "alarm",
    "Beep, bleep": "alarm",
    # Human movement / vocal
    "Walk, footsteps": "footsteps",
    "Run": "footsteps",
    "Shout": "shouting",
    "Yell": "shouting",
    "Screaming": "shouting",
    "Children shouting": "shouting",
    "Battle cry": "shouting",
    # Gunfire / ordnance
    "Gunshot, gunfire": "gunshot",
    "Machine gun": "gunshot",
    "Fusillade": "gunshot",
    "Artillery fire": "gunshot",
    "Cap gun": "gunshot",
    "Explosion": "unknown-anomaly",
    "Boom": "unknown-anomaly",
    # Construction
    "Jackhammer": "construction",
    "Hammer": "construction",
    "Drill": "construction",
    "Power tool": "construction",
    "Tools": "construction",
    "Sawing": "construction",
    "Chainsaw": "construction",
}


def map_audioset_scores(raw_scores: np.ndarray, class_names: list[str]) -> dict[str, float]:
    """Reduce 521 AudioSet sigmoid scores to EKO classes.

    Takes the max score per EKO class and keeps raw sigmoid values —
    normalizing would destroy absolute confidence (a quiet room would
    inflate whichever class happens to be least-zero).
    """
    mapped = {label: 0.0 for label in EKO_CLASSES}
    if not class_names:
        return mapped

    limit = min(len(class_names), len(raw_scores))
    for index in range(limit):
        eko_label = AUDIOSET_TO_EKO.get(class_names[index])
        if eko_label is None:
            continue
        mapped[eko_label] = max(mapped[eko_label], float(raw_scores[index]))

    return mapped
