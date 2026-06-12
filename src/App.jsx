// Mintforge — single-file UI.
// Warm dark "modeler's workbench" aesthetic. Procedural Tiger I preview that is
// replaced by real generated GLB meshes once the GPU sidecar produces them.

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  Anchor, Sparkles, Wand2, Package, Check, Upload, Plus, Cpu, AlertTriangle,
  History, Share2, RotateCcw, ArrowUp, Box, Maximize2, Layers, Settings2,
  Ruler, Beaker, Printer as PrinterIcon, ShieldCheck, FileDown, Loader2,
  Image as ImageIcon, ChevronRight, Droplet, Wind, Plug, Radio, Crosshair,
  Bomb, Anchor as AnchorIcon, Users, Shield, Wrench, Eye, Boxes,
} from "lucide-react";
import { api, waitForJob } from "./api.js";

// ---------------------------------------------------------------------------
// THEME TOKENS
// ---------------------------------------------------------------------------
const T = {
  bg: "#1a1714",
  bgDeep: "#15120f",
  panel: "#211d18",
  preview: "#0f1612",
  border: "#3a342c",
  borderHi: "#4c453a",
  text: "#f0e6d8",
  dim: "#b8a890",
  muted: "#7a6e5e",
  faint: "#5c5246",
  amber: "#d4a06b",
  sage: "#7ab272",
  steel: "#6b9bc4",
  rust: "#c47878",
  amberFill: "rgba(212,160,107,0.10)",
  sageFill: "rgba(122,178,114,0.10)",
  steelFill: "rgba(107,155,196,0.10)",
  rustFill: "rgba(196,120,120,0.10)",
};

const FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", "Cascadia Code", "Roboto Mono", Menlo, monospace';

// ---------------------------------------------------------------------------
// DATA — printers, scales, resins, parts, known subjects
// ---------------------------------------------------------------------------
const PRINTERS = [
  {
    id: "saturn4-ultra-16k", make: "Elegoo", model: "Saturn 4 Ultra 16K",
    tagline: "16K mono, big plate", volume: "218 × 123 × 220 mm",
    screen: '10.1" 16K mono', fmt: "ctb",
  },
  {
    id: "saturn4-ultra", make: "Elegoo", model: "Saturn 4 Ultra",
    tagline: "Fast 12K workhorse", volume: "218 × 123 × 220 mm",
    screen: '10.1" 12K mono', fmt: "ctb",
  },
  {
    id: "mars5-ultra", make: "Elegoo", model: "Mars 5 Ultra",
    tagline: "Compact 9K detail", volume: "153 × 77 × 165 mm",
    screen: '7" 9K mono', fmt: "ctb",
  },
  {
    id: "jupiter", make: "Elegoo", model: "Jupiter",
    tagline: "Large-format 6K", volume: "277 × 156 × 300 mm",
    screen: '12.8" 6K mono', fmt: "ctb",
  },
  {
    id: "photon-m7-pro", make: "Anycubic", model: "Photon Mono M7 Pro",
    tagline: "14K high-speed", volume: "223 × 126 × 230 mm",
    screen: '10.1" 14K mono', fmt: "pwma",
  },
  {
    id: "photon-m5s", make: "Anycubic", model: "Photon Mono M5s",
    tagline: "12K auto-leveling", volume: "218 × 123 × 200 mm",
    screen: '10.1" 12K mono', fmt: "pwms",
  },
  {
    id: "sonic-mighty-8k", make: "Phrozen", model: "Sonic Mighty 8K",
    tagline: "Roomy 8K plate", volume: "218 × 123 × 235 mm",
    screen: '10.1" 8K mono', fmt: "pm8",
  },
  {
    id: "halot-mage-pro", make: "Creality", model: "Halot Mage Pro",
    tagline: "8K integrated air purify", volume: "228 × 128 × 230 mm",
    screen: '10.3" 8K mono', fmt: "cxdlpv4",
  },
  {
    id: "custom", make: "Other", model: "Custom / Generic",
    tagline: "Define your own volume", volume: "User-defined",
    screen: "—", fmt: "stl",
  },
];

// Each scale lists the minimum build height it realistically needs so we can
// filter scales that won't fit a small printer.
const SCALES = [
  { id: "1-2400", label: "1:2400", use: "Naval (GHQ / fleet)", minMm: 8 },
  { id: "1-1800", label: "1:1800", use: "Naval (Axis & Allies)", minMm: 10 },
  { id: "1-1200", label: "1:1200", use: "Naval (coastal)", minMm: 14 },
  { id: "1-700", label: "1:700", use: "Waterline ships", minMm: 30 },
  { id: "1-600", label: "1:600", use: "Micro armour / air", minMm: 16 },
  { id: "1-300", label: "1:300", use: "6mm (Flames of War air)", minMm: 22 },
  { id: "1-285", label: "1:285", use: "6mm micro armour", minMm: 24 },
  { id: "1-200", label: "1:200", use: "Coastal / large air", minMm: 40 },
  { id: "1-144", label: "1:144", use: "12mm aircraft", minMm: 55 },
  { id: "1-100", label: "1:100", use: "15mm (Flames of War)", minMm: 60 },
  { id: "1-72", label: "1:72", use: "20mm (Bolt Action alt)", minMm: 80 },
  { id: "1-56", label: "1:56", use: "28mm (Bolt Action)", minMm: 95 },
  { id: "1-48", label: "1:48", use: "28mm+ vehicles", minMm: 110 },
  { id: "1-35", label: "1:35", use: "Display / large scale", minMm: 150 },
];

const RESINS = [
  { id: "abs-gray", name: "Gray ABS-like", note: "Crisp detail, brittle" },
  { id: "navy-tough", name: "Navy gray tough", note: "Impact resistant" },
  { id: "olive-tough", name: "Olive drab tough", note: "Durable, low-warp" },
  { id: "std-gray", name: "Standard gray", note: "General purpose" },
];

// Known subjects → category + curated reference counts. Drives detectSubject().
const KNOWN_SUBJECTS = {
  tiger: { label: "Tiger I", category: "tank", refs: 4 },
  panther: { label: "Panther", category: "tank", refs: 4 },
  sherman: { label: "M4 Sherman", category: "tank", refs: 4 },
  "t-34": { label: "T-34", category: "tank", refs: 3 },
  "is-2": { label: "IS-2", category: "tank", refs: 3 },
  spitfire: { label: "Spitfire", category: "aircraft", refs: 4 },
  mustang: { label: "P-51 Mustang", category: "aircraft", refs: 4 },
  yamato: { label: "Yamato", category: "ship", refs: 3 },
  iowa: { label: "USS Iowa", category: "ship", refs: 3 },
};

function detectSubject(prompt) {
  const p = (prompt || "").toLowerCase();
  for (const key of Object.keys(KNOWN_SUBJECTS)) {
    if (p.includes(key)) return { key, ...KNOWN_SUBJECTS[key] };
  }
  // Loose category fallbacks so parts library is still useful for unknowns.
  if (/tank|panzer|armou?r|hull|turret/.test(p)) return { key: null, label: null, category: "tank", refs: 0 };
  if (/aircraft|plane|fighter|bomber|wing|fuselage/.test(p)) return { key: null, label: null, category: "aircraft", refs: 0 };
  if (/ship|battleship|cruiser|destroyer|naval|hull deck/.test(p)) return { key: null, label: null, category: "ship", refs: 0 };
  if (/infantry|soldier|trooper|squad|figure/.test(p)) return { key: null, label: null, category: "infantry", refs: 0 };
  return { key: null, label: null, category: "tank", refs: 0 };
}

// Parts catalogs keyed by category. Each part has an icon + short description,
// and an `add` fn that mutates a three.js group to attach real geometry.
const PARTS = {
  tank: [
    { id: "jerrycans", name: "Jerry cans", desc: "4× fuel cans, rear deck", icon: Droplet },
    { id: "towcable", name: "Tow cable", desc: "Coiled on hull side", icon: Plug },
    { id: "cmdmg", name: "Commander MG", desc: "Cupola-mounted MG34", icon: Crosshair },
    { id: "aerial", name: "Radio aerial", desc: "Whip antenna", icon: Radio },
    { id: "crew", name: "Crew figure", desc: "Commander, hatch-up", icon: Users },
    { id: "tracklinks", name: "Spare track links", desc: "Glacis armour", icon: Boxes },
    { id: "tarp", name: "Tarpaulin", desc: "Rolled on fender", icon: Package },
    { id: "logs", name: "Unditching logs", desc: "Rear stowage", icon: Box },
    { id: "sandshields", name: "Sand shields", desc: "Fender skirts", icon: Shield },
    { id: "pioneer", name: "Pioneer tools", desc: "Shovel, axe, jack", icon: Wrench },
  ],
  aircraft: [
    { id: "bombs250", name: "250lb bombs", desc: "Underwing pair", icon: Bomb },
    { id: "bomb500", name: "500lb bomb", desc: "Centerline", icon: Bomb },
    { id: "droptank", name: "Drop tank", desc: "External fuel", icon: Droplet },
    { id: "wingmg", name: "Wing MGs", desc: ".303 Brownings", icon: Crosshair },
    { id: "cannon20", name: "20mm cannons", desc: "Hispano pair", icon: Crosshair },
    { id: "rockets", name: "RP-3 rockets", desc: "60lb rails", icon: Wind },
    { id: "pilot", name: "Pilot figure", desc: "Seated, canopy", icon: Users },
    { id: "stripes", name: "Invasion stripes", desc: "D-Day markings", icon: Layers },
    { id: "iff", name: "IFF antenna", desc: "Belly mast", icon: Radio },
  ],
  ship: [
    { id: "mainturret", name: "Main turret", desc: "Triple gun", icon: Crosshair },
    { id: "aaquad", name: "AA quad mount", desc: "Bofors", icon: Crosshair },
    { id: "lifeboats", name: "Lifeboats", desc: "Davit pair", icon: AnchorIcon },
    { id: "depthcharge", name: "Depth charge rack", desc: "Stern", icon: Boxes },
    { id: "radarmast", name: "Radar mast", desc: "Air search", icon: Radio },
    { id: "torpedo", name: "Torpedo tubes", desc: "Quad mount", icon: Wind },
    { id: "catapult", name: "Catapult & plane", desc: "Floatplane", icon: Wind },
    { id: "deckcrew", name: "Deck crew", desc: "Figures ×6", icon: Users },
  ],
  infantry: [
    { id: "fieldpack", name: "Field pack", desc: "Webbing + roll", icon: Package },
    { id: "rifle", name: "Rifle", desc: "Bolt-action", icon: Crosshair },
    { id: "smg", name: "SMG", desc: "Sub-machine gun", icon: Crosshair },
    { id: "lmg", name: "Light MG", desc: "Bipod-mounted", icon: Crosshair },
    { id: "grenade", name: "Grenade pouch", desc: "Belt-mounted", icon: Boxes },
    { id: "helmet", name: "Helmet", desc: "Steel pot", icon: Shield },
    { id: "gasmask", name: "Gas mask", desc: "Canister bag", icon: Eye },
    { id: "etool", name: "Entrenching tool", desc: "Folding spade", icon: Wrench },
    { id: "binos", name: "Binoculars", desc: "Case + strap", icon: Eye },
    { id: "boots", name: "Muddy boots", desc: "Weathered base", icon: Boxes },
  ],
};

// ---------------------------------------------------------------------------
// PROCEDURAL TIGER I — built from ~60 three.js primitives.
// Returns a THREE.Group. Olive-green family, roughness ~0.6.
// ---------------------------------------------------------------------------
const OLIVE = 0x6c8a4f;
const OLIVE_DK = 0x5a7340;
const OLIVE_LT = 0x7d9b5e;
const STEEL_DK = 0x3a3a34;
const RUBBER = 0x2a2723;

function mat(color, rough = 0.6, metal = 0.15) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function boxMesh(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}

function cylMesh(rt, rb, h, m, seg = 16) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
}

function buildTiger() {
  const tank = new THREE.Group();
  const olive = mat(OLIVE);
  const oliveDk = mat(OLIVE_DK);
  const oliveLt = mat(OLIVE_LT, 0.55);
  const steel = mat(STEEL_DK, 0.5, 0.4);
  const rubber = mat(RUBBER, 0.85, 0.05);

  // --- Lower hull -----------------------------------------------------------
  const lowerHull = boxMesh(6.4, 1.1, 3.0, oliveDk, 0, 0.55, 0);
  tank.add(lowerHull);

  // --- Upper hull (superstructure) -----------------------------------------
  const upperHull = boxMesh(6.0, 0.85, 3.2, olive, 0, 1.5, 0);
  tank.add(upperHull);

  // Sloped glacis plate at the front.
  const glacis = boxMesh(1.3, 0.85, 3.2, olive, 3.1, 1.35, 0);
  glacis.rotation.z = -0.5;
  tank.add(glacis);

  // Rear plate.
  const rearPlate = boxMesh(0.4, 0.85, 3.2, oliveDk, -3.05, 1.5, 0);
  tank.add(rearPlate);

  // --- Fenders (left/right), thin flat plates over the tracks ---------------
  for (const z of [1.75, -1.75]) {
    const fender = boxMesh(6.6, 0.08, 0.55, oliveDk, 0, 1.0, z);
    tank.add(fender);
  }

  // --- Turret ---------------------------------------------------------------
  const turret = new THREE.Group();
  turret.position.set(0.4, 2.25, 0);

  // Boxy main turret body.
  const turretBody = boxMesh(2.8, 1.0, 2.7, oliveLt, 0, 0, 0);
  turret.add(turretBody);

  // Rounded cylindrical turret front (the Tiger's curved mantlet face).
  const turretFront = cylMesh(0.5, 0.5, 2.7, oliveLt, 24);
  turretFront.rotation.x = Math.PI / 2;
  turretFront.position.set(1.4, 0, 0);
  turret.add(turretFront);

  // Gun mantlet block.
  const mantlet = cylMesh(0.42, 0.45, 0.7, steel, 20);
  mantlet.rotation.z = Math.PI / 2;
  mantlet.position.set(1.75, -0.05, 0);
  turret.add(mantlet);

  // --- 88mm barrel + muzzle brake ------------------------------------------
  const barrel = cylMesh(0.16, 0.18, 3.6, steel, 20);
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(3.7, -0.05, 0);
  turret.add(barrel);

  const muzzle = cylMesh(0.26, 0.26, 0.5, steel, 20);
  muzzle.rotation.z = Math.PI / 2;
  muzzle.position.set(5.45, -0.05, 0);
  turret.add(muzzle);

  // --- Commander's cupola (rounded) with periscopes + hatch -----------------
  const cupola = cylMesh(0.5, 0.55, 0.5, oliveLt, 24);
  cupola.position.set(-0.7, 0.72, 0.6);
  turret.add(cupola);

  const cupolaHatch = cylMesh(0.42, 0.42, 0.12, steel, 24);
  cupolaHatch.position.set(-0.7, 1.0, 0.6);
  turret.add(cupolaHatch);

  // Periscope nubs around the cupola.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const peri = boxMesh(0.12, 0.1, 0.16, steel, -0.7 + Math.cos(a) * 0.5, 0.74, 0.6 + Math.sin(a) * 0.5);
    peri.rotation.y = -a;
    turret.add(peri);
  }

  // Loader's hatch (flat round) on the other side.
  const loaderHatch = cylMesh(0.4, 0.4, 0.1, oliveLt, 20);
  loaderHatch.position.set(-0.4, 0.55, -0.7);
  turret.add(loaderHatch);

  // Smoke launcher clusters (two triples on the turret front corners).
  for (const z of [1.0, -1.0]) {
    const cluster = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const tube = cylMesh(0.08, 0.08, 0.42, steel, 12);
      tube.position.set(0, 0, i * 0.18 - 0.18);
      tube.rotation.x = 0.3;
      cluster.add(tube);
    }
    cluster.position.set(1.0, 0.4, z);
    turret.add(cluster);
  }

  tank.add(turret);
  tank.userData.turret = turret; // expose for parts that mount on the turret

  // --- Running gear: 8 interleaved road wheels per side (Schachtellaufwerk) --
  // Two offset rows simulate the overlapping wheel pattern.
  const wheelMat = rubber;
  const hubMat = steel;
  for (const side of [1, -1]) {
    const z = side * 1.55;
    for (let row = 0; row < 2; row++) {
      const rowOffset = row === 0 ? 0 : 0.18;
      const zRow = z + side * (row === 0 ? 0.0 : 0.14);
      for (let i = 0; i < 8; i++) {
        const x = -2.6 + i * 0.72 + rowOffset;
        const wheel = cylMesh(0.46, 0.46, 0.22, wheelMat, 20);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.5, zRow);
        tank.add(wheel);
        // Hub bolts (a thin disc + center).
        const hub = cylMesh(0.16, 0.16, 0.26, hubMat, 12);
        hub.rotation.x = Math.PI / 2;
        hub.position.set(x, 0.5, zRow + side * 0.04);
        tank.add(hub);
      }
    }

    // Drive sprocket (front) + idler (rear).
    const sprocket = cylMesh(0.5, 0.5, 0.24, steel, 14);
    sprocket.rotation.x = Math.PI / 2;
    sprocket.position.set(3.2, 0.55, z);
    tank.add(sprocket);

    const idler = cylMesh(0.42, 0.42, 0.24, steel, 14);
    idler.rotation.x = Math.PI / 2;
    idler.position.set(-3.0, 0.55, z);
    tank.add(idler);

    // Track loop: a flattened torus gives the curved ends + straight runs.
    const track = new THREE.Mesh(
      new THREE.TorusGeometry(0.0, 0.0, 8, 24), // placeholder dims, scaled below
      rubber
    );
    // Build the track as a stretched ring of small boxes instead, for a boxy
    // tread look that reads better than a torus at this scale.
    const trackGroup = new THREE.Group();
    const linkCount = 34;
    for (let i = 0; i < linkCount; i++) {
      const t = (i / linkCount) * Math.PI * 2;
      // Elliptical path around the running gear.
      const px = Math.cos(t) * 3.25;
      const py = 0.55 + Math.sin(t) * 0.62;
      const link = boxMesh(0.22, 0.14, 0.34, steel, px, py, z);
      link.rotation.z = t + Math.PI / 2;
      trackGroup.add(link);
    }
    tank.add(trackGroup);
  }

  // --- Rear stowage boxes + tow shackles ------------------------------------
  for (const z of [0.7, -0.7]) {
    const boxg = boxMesh(0.5, 0.5, 0.6, oliveDk, -3.3, 1.4, z);
    tank.add(boxg);
  }
  for (const z of [1.0, -1.0]) {
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.05, 8, 16), steel);
    shackle.position.set(3.5, 0.9, z);
    shackle.rotation.y = Math.PI / 2;
    tank.add(shackle);
  }

  // Center the group roughly on origin.
  tank.position.y = -0.9;
  return tank;
}

// ---------------------------------------------------------------------------
// PART GEOMETRY — each adds real primitives to the procedural tank model.
// Keyed by part id; unknown ids add a small generic stowage box so the model
// still visibly changes. Returns the THREE.Group that was added (for removal).
// ---------------------------------------------------------------------------
function addPartGeometry(model, partId) {
  const olive = mat(OLIVE);
  const oliveDk = mat(OLIVE_DK);
  const steel = mat(STEEL_DK, 0.5, 0.4);
  const wood = mat(0x6b5436, 0.8, 0.05);
  const canvas = mat(0x7a7256, 0.85, 0.05);
  const skin = mat(0xb08a64, 0.7, 0.05);
  const g = new THREE.Group();
  g.userData.partId = partId;

  const turret = model.userData?.turret;

  switch (partId) {
    case "jerrycans": {
      // 4 fuel cans with caps on the rear deck.
      for (let i = 0; i < 4; i++) {
        const can = boxMesh(0.32, 0.42, 0.18, oliveDk, -2.0 + i * 0.0, 1.95, -0.6 + i * 0.32);
        g.add(can);
        const cap = cylMesh(0.05, 0.05, 0.06, steel, 8);
        cap.position.set(-2.0, 2.18, -0.6 + i * 0.32);
        g.add(cap);
      }
      break;
    }
    case "towcable": {
      // Coiled cable along the hull side (a flattened torus).
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 24), steel);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(0.5, 1.05, 1.78);
      coil.scale.set(2.4, 1, 1);
      g.add(coil);
      break;
    }
    case "cmdmg": {
      // Receiver + barrel + mount + drum on the cupola.
      const base = turret || model;
      const mount = cylMesh(0.08, 0.1, 0.3, steel, 10);
      mount.position.set(-0.7, 1.15, 0.6);
      const receiver = boxMesh(0.5, 0.12, 0.12, steel, -0.45, 1.32, 0.6);
      const mgBarrel = cylMesh(0.04, 0.05, 0.7, steel, 10);
      mgBarrel.rotation.z = Math.PI / 2;
      mgBarrel.position.set(0.1, 1.32, 0.6);
      const drum = cylMesh(0.12, 0.12, 0.08, steel, 12);
      drum.position.set(-0.45, 1.22, 0.72);
      if (base === turret) {
        // Re-express positions relative to turret origin.
        mount.position.set(-1.1, -1.1, 0.6);
        receiver.position.set(-0.85, -0.93, 0.6);
        mgBarrel.position.set(-0.3, -0.93, 0.6);
        drum.position.set(-0.85, -1.03, 0.72);
      }
      g.add(mount, receiver, mgBarrel, drum);
      (base).add(g);
      return g; // attached to turret so it rotates with it
    }
    case "aerial": {
      // Thin tapered cylinder antenna.
      const ant = cylMesh(0.005, 0.04, 2.4, steel, 6);
      ant.position.set(-2.4, 2.7, 1.0);
      g.add(ant);
      break;
    }
    case "crew": {
      // Commander figure: torso + head + cap, hatch-up in the cupola.
      const torso = cylMesh(0.16, 0.2, 0.5, olive, 10);
      torso.position.set(-0.3, 3.0, 0.6);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skin);
      head.position.set(-0.3, 3.32, 0.6);
      const cap = cylMesh(0.14, 0.15, 0.1, oliveDk, 10);
      cap.position.set(-0.3, 3.42, 0.6);
      g.add(torso, head, cap);
      break;
    }
    case "tracklinks": {
      // Spare track links bolted on the glacis.
      for (let i = 0; i < 5; i++) {
        const link = boxMesh(0.1, 0.18, 0.4, steel, 2.4, 1.7 + i * 0.0, -0.8 + i * 0.4);
        link.rotation.z = -0.5;
        g.add(link);
      }
      break;
    }
    case "tarp": {
      // Rolled tarpaulin on a fender.
      const roll = cylMesh(0.22, 0.22, 1.4, canvas, 12);
      roll.rotation.x = Math.PI / 2;
      roll.position.set(-1.5, 1.2, 1.75);
      g.add(roll);
      break;
    }
    case "logs": {
      // Unditching logs across the rear.
      for (let i = 0; i < 3; i++) {
        const log = cylMesh(0.12, 0.14, 2.6, wood, 10);
        log.rotation.x = Math.PI / 2;
        log.position.set(-3.4, 1.0 + i * 0.26, 0);
        g.add(log);
      }
      break;
    }
    case "sandshields": {
      // Fender skirt plates along both sides.
      for (const z of [1.9, -1.9]) {
        const skirt = boxMesh(5.5, 0.5, 0.04, oliveDk, 0, 0.75, z);
        g.add(skirt);
      }
      break;
    }
    case "pioneer": {
      // Shovel + axe + jack block on the hull.
      const shovel = boxMesh(0.06, 0.9, 0.14, wood, 1.5, 1.05, 1.78);
      shovel.rotation.z = 0.2;
      const axe = boxMesh(0.05, 0.7, 0.1, wood, 0.6, 1.05, 1.78);
      const jack = boxMesh(0.3, 0.3, 0.5, steel, -1.0, 1.1, 1.78);
      g.add(shovel, axe, jack);
      break;
    }
    default: {
      // Generic stowage so unmapped parts still change the model visibly.
      const generic = boxMesh(0.4, 0.3, 0.5, oliveDk, -2.5, 1.85, 0);
      g.add(generic);
    }
  }

  model.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// 3D VIEWER — three.js canvas. Click-drag rotates, scroll zooms. No slider.
// Renders the procedural Tiger until a real GLB is provided via meshUrl.
// ---------------------------------------------------------------------------
function Viewer({ meshUrl, addedParts, wireframe, viewSignal, onLoadState }) {
  const mountRef = useRef(null);
  const stateRef = useRef({});

  // One-time scene setup.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const width = mount.clientWidth;
    const height = mount.clientHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(T.preview);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 200);
    const camDist = { value: 16 };
    camera.position.set(11, 7, 11);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.cursor = "grab";

    // --- Lighting: warm key + cool fill + amber rim ---
    const key = new THREE.DirectionalLight(0xfff1dc, 2.1);
    key.position.set(8, 12, 6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb8d4, 0.7);
    fill.position.set(-8, 4, -4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xd4a06b, 1.1);
    rim.position.set(-6, 5, -10);
    scene.add(rim);
    scene.add(new THREE.AmbientLight(0x4a4640, 0.6));

    // Thin ground reference ring.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(7.4, 7.6, 64),
      new THREE.MeshBasicMaterial({ color: 0x2a3a30, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -2.2;
    scene.add(ring);

    // Model holder group we rotate.
    const holder = new THREE.Group();
    scene.add(holder);

    // Initial procedural model.
    const procedural = buildTiger();
    holder.add(procedural);

    const s = stateRef.current;
    Object.assign(s, {
      scene, camera, renderer, holder, camDist,
      model: procedural, procedural, isProcedural: true,
      rotY: 0.7, rotX: 0.25, dragging: false, lastX: 0, lastY: 0,
      partGroups: {}, raf: 0, mount,
    });

    // --- Manual rotation + zoom handlers (no OrbitControls) ---
    const dom = renderer.domElement;
    function onDown(e) {
      s.dragging = true;
      s.lastX = e.clientX;
      s.lastY = e.clientY;
      dom.style.cursor = "grabbing";
    }
    function onMove(e) {
      if (!s.dragging) return;
      const dx = e.clientX - s.lastX;
      const dy = e.clientY - s.lastY;
      s.lastX = e.clientX;
      s.lastY = e.clientY;
      s.rotY += dx * 0.008;
      // Clamp X tilt to ±0.45 rad.
      s.rotX = Math.max(-0.45, Math.min(0.45, s.rotX + dy * 0.006));
    }
    function onUp() {
      s.dragging = false;
      dom.style.cursor = "grab";
    }
    function onWheel(e) {
      e.preventDefault();
      const d = s.camDist;
      d.value = Math.max(9, Math.min(28, d.value + (e.deltaY > 0 ? 1 : -1)));
    }
    dom.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    // --- Render loop ---
    function animate() {
      s.raf = requestAnimationFrame(animate);
      // Guard against null model while a GLB is loading.
      if (s.holder) {
        s.holder.rotation.y = s.rotY;
        s.holder.rotation.x = s.rotX;
      }
      // Apply zoom by moving camera along its current direction.
      const dir = new THREE.Vector3(1, 0.62, 1).normalize();
      camera.position.copy(dir.multiplyScalar(s.camDist.value));
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    }
    animate();

    // --- Resize handling ---
    const ro = new ResizeObserver(() => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(s.raf);
      ro.disconnect();
      dom.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      dom.removeEventListener("wheel", onWheel);
      renderer.dispose();
      if (dom.parentNode) dom.parentNode.removeChild(dom);
    };
  }, []);

  // Load a real GLB when meshUrl changes; fall back to procedural on error.
  useEffect(() => {
    const s = stateRef.current;
    if (!s.holder) return;
    if (!meshUrl) return; // keep procedural

    let cancelled = false;
    onLoadState?.("loading");
    const loader = new GLTFLoader();
    loader.load(
      meshUrl,
      (gltf) => {
        if (cancelled) return;
        // Remove current model from holder.
        if (s.model) s.holder.remove(s.model);
        const obj = gltf.scene;

        // Auto-center and ground-plant, scale to ~6 units.
        const box = new THREE.Box3().setFromObject(obj);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 6 / maxDim;
        obj.scale.setScalar(scale);
        // Recompute after scaling to plant on the ground.
        const box2 = new THREE.Box3().setFromObject(obj);
        obj.position.x -= (box2.min.x + box2.max.x) / 2;
        obj.position.z -= (box2.min.z + box2.max.z) / 2;
        obj.position.y -= box2.min.y; // sit on y=0
        obj.position.y -= 2.0; // align with ground ring

        s.holder.add(obj);
        s.model = obj;
        s.isProcedural = false;
        onLoadState?.("loaded");
      },
      undefined,
      (err) => {
        // On error, keep the procedural model and report.
        console.error("GLB load failed, keeping procedural model:", err);
        onLoadState?.("error");
      }
    );
    return () => {
      cancelled = true;
    };
  }, [meshUrl, onLoadState]);

  // Reflect added parts onto the procedural model (only while procedural).
  useEffect(() => {
    const s = stateRef.current;
    if (!s.model || !s.isProcedural) return;
    const want = new Set(addedParts);
    // Add new.
    for (const pid of addedParts) {
      if (!s.partGroups[pid]) {
        s.partGroups[pid] = addPartGeometry(s.model, pid);
      }
    }
    // Remove deselected (parts can't be re-added per spec, but guard anyway).
    for (const pid of Object.keys(s.partGroups)) {
      if (!want.has(pid)) {
        const grp = s.partGroups[pid];
        grp.parent?.remove(grp);
        delete s.partGroups[pid];
      }
    }
  }, [addedParts]);

  // Wireframe toggle.
  useEffect(() => {
    const s = stateRef.current;
    if (!s.model) return;
    s.model.traverse((o) => {
      if (o.isMesh && o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => (m.wireframe = wireframe));
        else o.material.wireframe = wireframe;
      }
    });
  }, [wireframe, meshUrl]);

  // External view commands (reset / top).
  useEffect(() => {
    const s = stateRef.current;
    if (!viewSignal || !s.holder) return;
    if (viewSignal.type === "reset") {
      s.rotY = 0.7;
      s.rotX = 0.25;
      s.camDist.value = 16;
    } else if (viewSignal.type === "top") {
      s.rotY = 0;
      s.rotX = 0.45;
      s.camDist.value = 18;
    }
  }, [viewSignal]);

  return <div ref={mountRef} style={{ width: "100%", height: "100%", borderRadius: 8, overflow: "hidden" }} />;
}

// ---------------------------------------------------------------------------
// SMALL UI PRIMITIVES
// ---------------------------------------------------------------------------
function Badge({ color = T.amber, fill, icon: Icon, children, mono }) {
  return (
    <span
      style={{
        display: "inline-flex", alignItems: "center", gap: 6,
        padding: "3px 8px", borderRadius: 6, fontSize: 11.5,
        color, background: fill || "transparent",
        border: `0.5px solid ${color}66`,
        fontFamily: mono ? MONO : FONT, whiteSpace: "nowrap",
      }}
    >
      {Icon && <Icon size={12} strokeWidth={2} />}
      {children}
    </span>
  );
}

function Dot({ color }) {
  return (
    <span style={{ width: 7, height: 7, borderRadius: 99, background: color, display: "inline-block", flexShrink: 0 }} />
  );
}

function IconBtn({ icon: Icon, title, onClick, active }) {
  return (
    <button
      title={title}
      onClick={onClick}
      style={{
        width: 30, height: 30, display: "grid", placeItems: "center",
        borderRadius: 6, cursor: "pointer",
        background: active ? T.amberFill : "transparent",
        border: `0.5px solid ${active ? T.amber + "66" : T.border}`,
        color: active ? T.amber : T.dim,
      }}
    >
      <Icon size={15} strokeWidth={2} />
    </button>
  );
}

function PrimaryBtn({ children, onClick, disabled, busy, icon: Icon, full }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || busy}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
        padding: "9px 16px", borderRadius: 7, fontSize: 13, fontWeight: 600,
        width: full ? "100%" : "auto",
        cursor: disabled || busy ? "not-allowed" : "pointer",
        background: disabled ? "rgba(212,160,107,0.18)" : T.amber,
        color: disabled ? T.muted : "#241c12",
        border: "none", opacity: disabled ? 0.7 : 1,
        fontFamily: FONT,
      }}
    >
      {busy ? <Loader2 size={15} className="mf-spin" /> : Icon ? <Icon size={15} strokeWidth={2.2} /> : null}
      {children}
    </button>
  );
}

function GhostBtn({ children, onClick, icon: Icon }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "inline-flex", alignItems: "center", gap: 7,
        padding: "9px 14px", borderRadius: 7, fontSize: 12.5, fontWeight: 500,
        cursor: "pointer", background: "transparent", color: T.dim,
        border: `0.5px solid ${T.borderHi}`, fontFamily: FONT,
      }}
    >
      {Icon && <Icon size={14} strokeWidth={2} />}
      {children}
    </button>
  );
}

// Tiny stylized tank silhouettes per orientation for filled reference slots.
function TankSilhouette({ view }) {
  const stroke = T.dim;
  const common = { fill: "none", stroke, strokeWidth: 1.4, strokeLinejoin: "round" };
  if (view === "FRONT")
    return (
      <svg viewBox="0 0 60 48" width="100%" height="100%">
        <rect x="14" y="22" width="32" height="14" rx="2" {...common} />
        <rect x="20" y="12" width="20" height="12" rx="3" {...common} />
        <line x1="30" y1="12" x2="30" y2="4" {...common} />
        <circle cx="18" cy="38" r="4" {...common} />
        <circle cx="42" cy="38" r="4" {...common} />
      </svg>
    );
  if (view === "SIDE")
    return (
      <svg viewBox="0 0 60 48" width="100%" height="100%">
        <rect x="8" y="24" width="44" height="10" rx="2" {...common} />
        <rect x="20" y="14" width="18" height="10" rx="2" {...common} />
        <line x1="38" y1="18" x2="58" y2="18" {...common} />
        <circle cx="14" cy="36" r="3.5" {...common} />
        <circle cx="24" cy="36" r="3.5" {...common} />
        <circle cx="34" cy="36" r="3.5" {...common} />
        <circle cx="44" cy="36" r="3.5" {...common} />
      </svg>
    );
  if (view === "TOP")
    return (
      <svg viewBox="0 0 60 48" width="100%" height="100%">
        <rect x="12" y="10" width="36" height="28" rx="3" {...common} />
        <circle cx="30" cy="24" r="8" {...common} />
        <line x1="30" y1="24" x2="56" y2="24" {...common} />
      </svg>
    );
  // 3/4
  return (
    <svg viewBox="0 0 60 48" width="100%" height="100%">
      <path d="M10 30 L40 30 L48 24 L18 24 Z" {...common} />
      <rect x="22" y="14" width="16" height="10" rx="2" {...common} />
      <line x1="38" y1="18" x2="56" y2="14" {...common} />
      <circle cx="16" cy="34" r="3" {...common} />
      <circle cx="28" cy="34" r="3" {...common} />
      <circle cx="38" cy="34" r="3" {...common} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// ONBOARDING — step 1 printer, step 2 scale
// ---------------------------------------------------------------------------
function StepIndicator({ step }) {
  const items = ["Printer", "Scale", "Workspace"];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "center", marginBottom: 28 }}>
      {items.map((label, i) => {
        const n = i + 1;
        const active = n === step;
        const done = n < step;
        const color = active ? T.amber : done ? T.sage : T.muted;
        return (
          <React.Fragment key={label}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span
                style={{
                  width: 20, height: 20, borderRadius: 99, display: "grid", placeItems: "center",
                  fontSize: 11, fontFamily: MONO,
                  color: active ? "#241c12" : color,
                  background: active ? T.amber : "transparent",
                  border: `0.5px solid ${color}88`,
                }}
              >
                {done ? <Check size={12} /> : n}
              </span>
              <span style={{ fontSize: 12.5, color, fontWeight: active ? 600 : 400 }}>{label}</span>
            </div>
            {i < items.length - 1 && <ChevronRight size={14} color={T.faint} />}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function OnboardShell({ step, title, subtitle, children }) {
  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: FONT, padding: "40px 32px 60px" }}>
      <div style={{ maxWidth: 1080, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "center", marginBottom: 26 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: T.amber, display: "grid", placeItems: "center" }}>
            <Anchor size={17} color="#241c12" strokeWidth={2.4} />
          </div>
          <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: 0.2 }}>Mintforge</span>
        </div>
        <StepIndicator step={step} />
        <h1 style={{ fontSize: 22, fontWeight: 700, textAlign: "center", margin: "0 0 6px" }}>{title}</h1>
        <p style={{ fontSize: 13.5, color: T.dim, textAlign: "center", margin: "0 0 30px" }}>{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

function PrinterPicker({ onPick }) {
  return (
    <OnboardShell step={1} title="Choose your printer" subtitle="Sets the build volume and the native slice format Mintforge exports to.">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
        {PRINTERS.map((p) => (
          <button
            key={p.id}
            onClick={() => onPick(p)}
            style={{
              textAlign: "left", padding: 16, borderRadius: 10, cursor: "pointer",
              background: T.panel, border: `0.5px solid ${T.border}`, color: T.text,
              transition: "border-color .15s",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = T.amber + "88")}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = T.border)}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontSize: 11.5, color: T.muted, textTransform: "uppercase", letterSpacing: 0.5 }}>{p.make}</span>
              <Badge color={T.steel} fill={T.steelFill} mono>{p.fmt}</Badge>
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, margin: "4px 0 2px" }}>{p.model}</div>
            <div style={{ fontSize: 12, color: T.dim, marginBottom: 10 }}>{p.tagline}</div>
            <div style={{ display: "flex", gap: 12, fontSize: 11.5, color: T.muted }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Box size={12} />{p.volume}</span>
            </div>
            <div style={{ fontSize: 11.5, color: T.muted, marginTop: 4, display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Layers size={12} />{p.screen}
            </div>
          </button>
        ))}
      </div>
    </OnboardShell>
  );
}

function ScalePicker({ printer, onPick, onBack }) {
  // Filter scales that physically fit the printer's build height.
  const heightMm = useMemo(() => {
    if (printer.id === "custom") return 9999;
    const m = printer.volume.match(/×\s*([\d.]+)\s*mm$/);
    return m ? parseFloat(m[1]) : 9999;
  }, [printer]);
  const usable = SCALES.filter((s) => s.minMm <= heightMm);

  return (
    <OnboardShell
      step={2}
      title="Pick a scale"
      subtitle={`Scales that fit the ${printer.model}. This drives mesh sizing and hollowing limits.`}
    >
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
        {usable.map((s) => (
          <button
            key={s.id}
            onClick={() => onPick(s)}
            style={{
              textAlign: "left", padding: 14, borderRadius: 10, cursor: "pointer",
              background: T.panel, border: `0.5px solid ${T.border}`, color: T.text,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.borderColor = T.sage + "88")}
            onMouseLeave={(e) => (e.currentTarget.style.borderColor = T.border)}
          >
            <div style={{ fontSize: 18, fontWeight: 700, fontFamily: MONO, color: T.sage }}>{s.label}</div>
            <div style={{ fontSize: 12, color: T.dim, marginTop: 4 }}>{s.use}</div>
          </button>
        ))}
      </div>
      <div style={{ textAlign: "center", marginTop: 26 }}>
        <GhostBtn onClick={onBack} icon={RotateCcw}>Back to printers</GhostBtn>
      </div>
    </OnboardShell>
  );
}

// ---------------------------------------------------------------------------
// WORKSPACE SUB-COMPONENTS
// ---------------------------------------------------------------------------
function Dropdown({ icon: Icon, color, label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((o) => !o)}
        style={{
          display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 12px",
          borderRadius: 7, cursor: "pointer", background: T.panel,
          border: `0.5px solid ${T.border}`, color: T.text, fontSize: 12.5, fontFamily: FONT,
        }}
      >
        <Icon size={14} color={color} strokeWidth={2} />
        <span style={{ color: T.muted, fontSize: 11 }}>{label}</span>
        <span style={{ fontWeight: 600 }}>{value}</span>
        <ChevronRight size={13} color={T.muted} style={{ transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }} />
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 10 }} />
          <div
            style={{
              position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 11,
              background: T.panel, border: `0.5px solid ${T.borderHi}`, borderRadius: 8,
              padding: 4, minWidth: 200, boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
            }}
          >
            {options.map((o) => (
              <button
                key={o.id}
                onClick={() => { onChange(o); setOpen(false); }}
                style={{
                  display: "block", width: "100%", textAlign: "left", padding: "8px 10px",
                  borderRadius: 6, cursor: "pointer", background: o.id === value ? T.amberFill : "transparent",
                  border: "none", color: T.text, fontSize: 12.5, fontFamily: FONT,
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = T.bgDeep)}
                onMouseLeave={(e) => (e.currentTarget.style.background = o.id === value ? T.amberFill : "transparent")}
              >
                <div style={{ fontWeight: 600 }}>{o.name}</div>
                {o.note && <div style={{ fontSize: 11, color: T.muted }}>{o.note}</div>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ConversationRow({ kind, text, tag, time }) {
  const cfg = {
    initial: { icon: Sparkles, color: T.amber, label: "Initial" },
    edit: { icon: Wand2, color: T.steel, label: "Edit" },
    part: { icon: Package, color: T.sage, label: "Part" },
  }[kind];
  const Icon = cfg.icon;
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "8px 0" }}>
      <div style={{ width: 26, height: 26, borderRadius: 6, display: "grid", placeItems: "center", background: cfg.color + "1a", flexShrink: 0 }}>
        <Icon size={14} color={cfg.color} strokeWidth={2} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: T.text }}>{text}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
          <Check size={12} color={T.sage} />
          <span style={{ fontSize: 11, color: T.muted }}>{tag || cfg.label} · {time}</span>
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, children, last }) {
  return (
    <div
      style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        padding: "11px 0", borderBottom: last ? "none" : `0.5px solid ${T.border}`,
      }}
    >
      <span style={{ fontSize: 12.5, color: T.dim }}>{label}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>{children}</div>
    </div>
  );
}

function Toggle({ on, onClick, disabled }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      style={{
        width: 36, height: 20, borderRadius: 99, position: "relative", cursor: disabled ? "not-allowed" : "pointer",
        background: on ? T.amber : T.border, border: "none", opacity: disabled ? 0.4 : 1, transition: "background .15s",
      }}
    >
      <span
        style={{
          position: "absolute", top: 2, left: on ? 18 : 2, width: 16, height: 16, borderRadius: 99,
          background: on ? "#241c12" : T.dim, transition: "left .15s",
        }}
      />
    </button>
  );
}

const PREFLIGHT_DEFS = [
  { id: "manifold", label: "Manifold mesh", status: "pass", note: "Watertight" },
  { id: "supports", label: "Auto-supports", status: "pass", note: "412 generated" },
  { id: "hollow", label: "Hollow", status: "info", note: "1.8mm wall" },
  { id: "drain", label: "Drain holes", status: "pass", note: "2 × 3mm" },
  { id: "trapped", label: "Trapped volumes", status: "pass", note: "None found" },
  { id: "orient", label: "Print orientation", status: "pass", note: "Hull up · 38°" },
  { id: "thin", label: "Thin features", status: "warn", note: "Aerial < 0.4mm" },
  { id: "fit", label: "Build plate fit", status: "pass", note: "62% of plate" },
];

const STATUS_COLOR = { pass: T.sage, info: T.steel, warn: T.amber, skip: T.muted };

function PreflightCard({ def }) {
  const color = STATUS_COLOR[def.status];
  return (
    <div style={{ padding: "11px 12px", borderRadius: 8, background: T.bgDeep, border: `0.5px solid ${T.border}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
        <Dot color={color} />
        <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>{def.label}</span>
      </div>
      <div style={{ fontSize: 11, color: T.muted, paddingLeft: 14 }}>{def.note}</div>
    </div>
  );
}

function RefSlot({ view, filled, source, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: 96, height: 76, borderRadius: 8, cursor: "pointer", position: "relative",
        background: filled ? T.bgDeep : "transparent",
        border: filled ? `0.5px solid ${T.border}` : `1px dashed ${T.borderHi}`,
        display: "grid", placeItems: "center", padding: 8, overflow: "hidden",
      }}
    >
      {filled ? (
        <>
          <div style={{ width: "100%", height: "100%", opacity: 0.8 }}>
            <TankSilhouette view={view} />
          </div>
          <span style={{ position: "absolute", top: 4, left: 5, fontSize: 8.5, color: T.muted, fontFamily: MONO }}>{view}</span>
          <span
            style={{
              position: "absolute", bottom: 3, right: 4, fontSize: 8, fontFamily: MONO,
              color: source === "CURATED" ? T.sage : T.steel,
              background: source === "CURATED" ? T.sageFill : T.steelFill,
              padding: "1px 4px", borderRadius: 4,
            }}
          >
            {source}
          </span>
        </>
      ) : (
        <div style={{ display: "grid", placeItems: "center", gap: 4, color: T.muted }}>
          <Plus size={16} />
          <span style={{ fontSize: 9, fontFamily: MONO }}>{view}</span>
        </div>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// MAIN APP
// ---------------------------------------------------------------------------
const SEED_HISTORY = [
  { kind: "initial", text: "German Tiger I heavy tank, mid-production Eastern Front, 1943", tag: "Initial", time: "just now" },
  { kind: "edit", text: "Add stowage boxes to the rear hull", tag: "Edit", time: "moments ago" },
];

export default function App() {
  const [phase, setPhase] = useState("printer"); // printer | scale | workspace
  const [printer, setPrinter] = useState(null);
  const [scale, setScale] = useState(null);
  const [resin, setResin] = useState(RESINS[2]); // Olive drab tough default

  if (phase === "printer")
    return <PrinterPicker onPick={(p) => { setPrinter(p); setPhase("scale"); }} />;
  if (phase === "scale")
    return (
      <ScalePicker
        printer={printer}
        onBack={() => setPhase("printer")}
        onPick={(s) => { setScale(s); setPhase("workspace"); }}
      />
    );
  return (
    <Workspace
      printer={printer}
      scale={scale}
      resin={resin}
      setResin={setResin}
      onChangePrinter={() => setPhase("printer")}
      onChangeScale={() => setPhase("scale")}
    />
  );
}

function Workspace({ printer, scale, resin, setResin, onChangePrinter, onChangeScale }) {
  // ---- Sidecar health (polled every 10s) ----
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState(true); // assume down until proven up

  const pollHealth = useCallback(async () => {
    try {
      const h = await api.health();
      setHealth(h);
      setHealthErr(false);
    } catch {
      setHealth(null);
      setHealthErr(true);
    }
  }, []);

  useEffect(() => {
    pollHealth();
    const t = setInterval(pollHealth, 10000);
    return () => clearInterval(t);
  }, [pollHealth]);

  const sidecarUp = !healthErr && !!health;
  const cudaOk = sidecarUp && health?.cuda_available;
  const canGenerate = sidecarUp && cudaOk;

  // ---- Conversation + prompt ----
  const [history, setHistory] = useState(SEED_HISTORY);
  const [prompt, setPrompt] = useState("");
  const initialPrompt = SEED_HISTORY[0].text;
  const subject = useMemo(() => detectSubject(prompt || initialPrompt), [prompt]);

  // ---- References (4 slots) ----
  const [refs, setRefs] = useState({
    front: { filled: true, source: "CURATED", file: null },
    side: { filled: true, source: "CURATED", file: null },
    top: { filled: false, source: null, file: null },
    quarter: { filled: true, source: "CURATED", file: null },
  });
  const fileInputRef = useRef(null);
  const pendingSlot = useRef(null);

  const refCount = Object.values(refs).filter((r) => r.filled).length;
  const refQuality =
    refCount >= 4 ? { color: T.sage, label: "Excellent · multi-view" }
      : refCount >= 2 ? { color: T.amber, label: `${refCount} views` }
        : refCount === 1 ? { color: T.amber, label: "Single view" }
          : { color: T.rust, label: "Text-only" };

  function openPicker(slot) {
    pendingSlot.current = slot;
    fileInputRef.current?.click();
  }
  function onFileChosen(e) {
    const file = e.target.files?.[0];
    const slot = pendingSlot.current;
    if (file && slot) {
      setRefs((r) => ({ ...r, [slot]: { filled: true, source: "UPLOADED", file } }));
    }
    e.target.value = ""; // allow re-pick of same file
  }
  function loadCuratedSet() {
    setRefs({
      front: { filled: true, source: "CURATED", file: null },
      side: { filled: true, source: "CURATED", file: null },
      top: { filled: true, source: "CURATED", file: null },
      quarter: { filled: true, source: "CURATED", file: null },
    });
  }

  // ---- Generation state ----
  const [genJob, setGenJob] = useState(null);   // { id, state, elapsed_seconds }
  const [meshUrl, setMeshUrl] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [loadState, setLoadState] = useState("idle");

  async function handleGenerate() {
    if (!canGenerate) return;
    setGenerating(true);
    setGenJob({ id: null, state: "queued", elapsed_seconds: 0 });
    try {
      const images = {
        front: refs.front.file, side: refs.side.file,
        top: refs.top.file, quarter: refs.quarter.file,
      };
      const { job_id } = await api.generate({
        images, prompt: prompt || initialPrompt, scale: scale.label,
      });
      const final = await waitForJob(job_id, (j) => setGenJob(j));
      if (final.state === "complete") {
        setMeshUrl(api.meshUrl(job_id));
      }
    } catch (e) {
      setGenJob({ id: null, state: "error", error: String(e.message || e) });
    } finally {
      setGenerating(false);
    }
  }

  // ---- Text edit (Apply edit) ----
  async function applyEdit() {
    const text = prompt.trim();
    if (!text) return;
    setEditBusy(true);
    setHistory((h) => [...h, { kind: "edit", text, tag: "Edit", time: "just now" }]);
    setPrompt("");
    // In v1 a text edit re-runs generation conceptually; here we simulate the
    // pipeline tick if the sidecar is up, else just record it.
    await new Promise((r) => setTimeout(r, 600));
    setEditBusy(false);
  }

  // ---- Parts library ----
  const [addedParts, setAddedParts] = useState([]);
  const [partBusy, setPartBusy] = useState(null);
  const catalog = PARTS[subject.category] || PARTS.tank;

  async function addPart(part) {
    if (addedParts.includes(part.id) || partBusy) return;
    setPartBusy(part.id);
    // If a real generated mesh exists and sidecar up, call the boolean endpoint.
    try {
      if (genJob?.id && sidecarUp) {
        await api.addPart({ sourceJob: genJob.id, partId: part.id });
      } else {
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch {
      /* fall through — still reflect on procedural model */
    }
    setAddedParts((a) => [...a, part.id]);
    setHistory((h) => [...h, { kind: "part", text: `Added: ${part.name}`, tag: "Part", time: "just now" }]);
    setPartBusy(null);
  }

  // ---- Viewer controls ----
  const [wireframe, setWireframe] = useState(false);
  const [viewSignal, setViewSignal] = useState(null);
  const [resetN, setResetN] = useState(0);

  // ---- Settings ----
  const [autoSupports, setAutoSupports] = useState(true);
  const tinyScale = ["1-2400", "1-1800", "1-1200", "1-600"].includes(scale.id);
  const seed = useMemo(() => Math.floor(Math.random() * 4294967295), []);

  const buildVolume = printer.id === "custom" ? "User-defined" : printer.volume;

  // ===== RENDER =====
  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: FONT }}>
      <style>{`
        .mf-spin { animation: mf-spin 0.9s linear infinite; }
        @keyframes mf-spin { to { transform: rotate(360deg); } }
        .mf-scroll::-webkit-scrollbar { height: 8px; width: 8px; }
        .mf-scroll::-webkit-scrollbar-thumb { background: ${T.border}; border-radius: 99px; }
        ::selection { background: ${T.amber}44; }
      `}</style>

      {/* Hidden file input for reference uploads */}
      <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChosen} style={{ display: "none" }} />

      <div style={{ maxWidth: 1320, margin: "0 auto", padding: "18px 24px 60px" }}>
        {/* ---- HEADER ---- */}
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <div style={{ width: 30, height: 30, borderRadius: 8, background: T.amber, display: "grid", placeItems: "center" }}>
              <Anchor size={17} color="#241c12" strokeWidth={2.4} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1 }}>Mintforge</div>
              <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>Tiger I · Eastern Front</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: T.sage }}>
              <Dot color={T.sage} /> Auto-saved
            </span>
            <IconBtn icon={History} title="History" />
            <IconBtn icon={Share2} title="Share" />
            <div style={{ width: 28, height: 28, borderRadius: 99, background: T.borderHi, display: "grid", placeItems: "center", fontSize: 12, color: T.text, fontWeight: 600 }}>E</div>
          </div>
        </header>

        {/* ---- SIDECAR STATUS BANNERS ---- */}
        {healthErr && (
          <Banner color={T.rust} fill={T.rustFill} icon={AlertTriangle}>
            <b>Python sidecar unreachable.</b> The GPU inference service at 127.0.0.1:8765 isn't responding. Generation is disabled — start the sidecar (see BUILD.md). The UI remains fully usable with the preview model.
          </Banner>
        )}
        {sidecarUp && !cudaOk && (
          <Banner color={T.amber} fill={T.amberFill} icon={AlertTriangle}>
            <b>No CUDA GPU detected.</b> The sidecar is running but TRELLIS needs an NVIDIA GPU. Generation is disabled. {health?.gpu_name ? `Detected: ${health.gpu_name}.` : ""}
          </Banner>
        )}
        {generating && genJob && (
          <Banner color={T.amber} fill={T.amberFill} icon={Loader2} spin>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", gap: 12 }}>
              <span>
                <b style={{ textTransform: "capitalize" }}>{(genJob.state || "queued").replace("_", " ")}</b>
                {" · "}generating on GPU…
              </span>
              <span style={{ fontFamily: MONO, fontSize: 11.5, color: T.dim, display: "flex", gap: 14 }}>
                <span>{Math.round(genJob.elapsed_seconds || 0)}s elapsed</span>
                {health?.gpu_name && <span>{health.gpu_name}</span>}
              </span>
            </div>
          </Banner>
        )}

        {/* ---- WORKSPACE BAR ---- */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "14px 0 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, color: T.muted }}>WORKSPACE</span>
            <Dropdown
              icon={PrinterIcon} color={T.amber} label="Printer" value={printer.id}
              options={PRINTERS.map((p) => ({ id: p.id, name: p.model, note: p.volume }))}
              onChange={() => onChangePrinter()}
            />
            <Dropdown
              icon={Ruler} color={T.sage} label="Scale" value={scale.id}
              options={SCALES.map((s) => ({ id: s.id, name: s.label, note: s.use }))}
              onChange={() => onChangeScale()}
            />
            <Dropdown
              icon={Beaker} color={T.steel} label="Resin" value={resin.id}
              options={RESINS}
              onChange={(o) => setResin(RESINS.find((r) => r.id === o.id))}
            />
          </div>
          <span style={{ fontSize: 11.5, color: T.muted, fontFamily: MONO }}>{buildVolume}</span>
        </div>

        {/* ---- CONVERSATION THREAD ---- */}
        <Panel>
          <div className="mf-scroll" style={{ maxHeight: 168, overflowY: "auto", paddingRight: 6 }}>
            {history.map((row, i) => (
              <ConversationRow key={i} {...row} />
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, paddingTop: 12, borderTop: `0.5px solid ${T.border}` }}>
            <button
              onClick={() => openPicker("quarter")}
              title="Attach photo"
              style={{ width: 34, height: 34, borderRadius: 7, display: "grid", placeItems: "center", background: T.bgDeep, border: `0.5px solid ${T.border}`, color: T.dim, cursor: "pointer", flexShrink: 0 }}
            >
              <ImageIcon size={15} />
            </button>
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe an edit — e.g. “zimmerit coating, remove smoke launchers”"
              style={{
                flex: 1, padding: "9px 12px", borderRadius: 7, fontSize: 13,
                background: T.bgDeep, border: `0.5px solid ${T.amber}66`, color: T.text,
                outline: "none", fontFamily: FONT,
              }}
            />
            <PrimaryBtn onClick={applyEdit} busy={editBusy} icon={Wand2} disabled={!prompt.trim()}>
              Apply edit
            </PrimaryBtn>
          </div>
        </Panel>

        {/* ---- MULTI-VIEW REFERENCE GRID ---- */}
        <Panel>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Dot color={refQuality.color} />
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>References</span>
              <span style={{ fontSize: 11.5, color: refQuality.color }}>{refQuality.label}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {subject.label && refCount < 4 && (
                <button
                  onClick={loadCuratedSet}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 11px", borderRadius: 7, fontSize: 12, cursor: "pointer", background: T.amberFill, border: `0.5px solid ${T.amber}66`, color: T.amber, fontFamily: FONT }}
                >
                  <Sparkles size={13} /> Use {subject.label} curated set
                </button>
              )}
              <GhostBtn icon={Upload} onClick={() => openPicker("front")}>Upload</GhostBtn>
              <PrimaryBtn icon={Cpu} onClick={handleGenerate} disabled={!canGenerate} busy={generating}>
                Generate on GPU
              </PrimaryBtn>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            {[
              ["front", "FRONT"], ["side", "SIDE"], ["top", "TOP"], ["quarter", "3/4"],
            ].map(([slot, view]) => (
              <RefSlot
                key={slot}
                view={view}
                filled={refs[slot].filled}
                source={refs[slot].source}
                onClick={() => openPicker(slot)}
              />
            ))}
          </div>
        </Panel>

        {/* ---- MAIN GRID: 3D preview (1.7fr) + settings (1fr) ---- */}
        <div style={{ display: "grid", gridTemplateColumns: "1.7fr 1fr", gap: 16, marginTop: 4 }}>
          {/* LEFT — 3D PREVIEW */}
          <Panel pad={0}>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", padding: 14, paddingBottom: 10 }}>
              <Badge color={T.sage} fill={T.sageFill} icon={Box}>Hard-surface · 386k tris</Badge>
              <Badge color={T.amber} fill={T.amberFill} icon={Cpu}>TRELLIS 2 · Maximum</Badge>
              <Badge color={T.steel} fill={T.steelFill} mono>v3 · {addedParts.length + 2} changes</Badge>
              <Badge color={refQuality.color} icon={Eye}>{refQuality.label}</Badge>
            </div>

            <div style={{ position: "relative", height: 420, margin: "0 14px" }}>
              <Viewer
                key="viewer"
                meshUrl={meshUrl}
                addedParts={addedParts}
                wireframe={wireframe}
                viewSignal={viewSignal}
                onLoadState={setLoadState}
              />
              {loadState === "loading" && (
                <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", background: "rgba(15,22,18,0.6)", borderRadius: 8 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: T.amber, fontSize: 13 }}>
                    <Loader2 size={16} className="mf-spin" /> Loading generated mesh…
                  </span>
                </div>
              )}
            </div>

            {/* Viewer toolbar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: 14 }}>
              <div style={{ display: "flex", gap: 7 }}>
                <IconBtn icon={RotateCcw} title="Reset view" onClick={() => setViewSignal({ type: "reset", n: resetN + 1, _: Date.now() })} />
                <IconBtn icon={ArrowUp} title="Top view" onClick={() => setViewSignal({ type: "top", _: Date.now() })} />
                <IconBtn icon={Boxes} title="Wireframe" active={wireframe} onClick={() => setWireframe((w) => !w)} />
                <IconBtn icon={Maximize2} title="Fullscreen" onClick={() => document.querySelector("canvas")?.requestFullscreen?.()} />
              </div>
              <span style={{ fontSize: 11, color: T.muted }}>Click and drag to rotate · scroll to zoom</span>
            </div>
          </Panel>

          {/* RIGHT — SETTINGS LIST */}
          <Panel>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <Settings2 size={14} color={T.dim} />
              <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: 0.3 }}>Print settings</span>
            </div>
            <SettingRow label="Detail level">
              <Badge color={T.amber} fill={T.amberFill}>Maximum</Badge>
            </SettingRow>
            <SettingRow label="Layer height">
              <span style={{ fontFamily: MONO, fontSize: 12.5, color: T.text }}>0.03 mm</span>
            </SettingRow>
            <SettingRow label="Orientation">
              <span style={{ fontSize: 12.5, color: T.text }}>Hull up · 38°</span>
            </SettingRow>
            <SettingRow label="Auto-supports">
              <Toggle on={autoSupports} onClick={() => setAutoSupports((s) => !s)} />
            </SettingRow>
            <SettingRow label="Hollow">
              {tinyScale ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: T.muted }}>
                  <Dot color={T.muted} /> Too small at {scale.label}
                </span>
              ) : (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: T.sage }}>
                  <Dot color={T.sage} /> 1.8 mm wall
                </span>
              )}
            </SettingRow>
            <SettingRow label="Generation seed" last>
              <span style={{ fontFamily: MONO, fontSize: 12, color: T.dim }}>{seed}</span>
            </SettingRow>
            <div style={{ marginTop: 12, padding: "10px 12px", borderRadius: 8, background: T.steelFill, border: `0.5px solid ${T.steel}44` }}>
              <div style={{ display: "flex", gap: 8, fontSize: 11.5, color: T.steel, alignItems: "flex-start" }}>
                <Plug size={13} style={{ marginTop: 1, flexShrink: 0 }} />
                <span>Gun barrel printed separately on the detail sprue for strength.</span>
              </div>
            </div>
          </Panel>
        </div>

        {/* ---- PARTS LIBRARY ---- */}
        <Panel>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <Plus size={14} color={T.amber} />
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>Add to model</span>
            <span style={{ fontSize: 11, color: T.muted, textTransform: "capitalize" }}>· {subject.category} parts</span>
          </div>
          <div className="mf-scroll" style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 6 }}>
            {catalog.map((part) => {
              const added = addedParts.includes(part.id);
              const busy = partBusy === part.id;
              const Icon = part.icon;
              return (
                <button
                  key={part.id}
                  onClick={() => addPart(part)}
                  disabled={added || busy}
                  style={{
                    flexShrink: 0, width: 168, textAlign: "left", padding: 12, borderRadius: 9,
                    cursor: added ? "default" : busy ? "wait" : "pointer",
                    background: added ? T.sageFill : T.bgDeep,
                    border: `0.5px solid ${added ? T.sage + "66" : T.border}`,
                    color: T.text, fontFamily: FONT,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <div style={{ width: 26, height: 26, borderRadius: 6, display: "grid", placeItems: "center", background: added ? T.sage + "22" : T.panel }}>
                      {busy ? <Loader2 size={14} className="mf-spin" color={T.amber} /> : added ? <Check size={14} color={T.sage} /> : <Icon size={14} color={T.dim} />}
                    </div>
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{part.name}</div>
                  <div style={{ fontSize: 11, color: T.muted, marginTop: 2 }}>{part.desc}</div>
                </button>
              );
            })}
          </div>
        </Panel>

        {/* ---- PRE-FLIGHT CHECKS ---- */}
        <Panel>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={15} color={T.sage} />
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>Pre-flight</span>
              <span style={{ fontSize: 11.5, color: T.muted }}>· 7 of 8 checks passed</span>
            </div>
            <span style={{ fontSize: 11.5, color: T.sage, display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Check size={13} /> Validated · ready to slice
            </span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            {PREFLIGHT_DEFS.map((d) => (
              <PreflightCard key={d.id} def={d} />
            ))}
          </div>
        </Panel>

        {/* ---- FOOTER ---- */}
        <div
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            marginTop: 18, padding: "16px 18px", borderRadius: 12,
            background: T.panel, border: `0.5px solid ${T.border}`,
          }}
        >
          <div style={{ display: "flex", gap: 28 }}>
            <Stat label="TIME" color={T.amber} value="8h 12m" />
            <Stat label="RESIN" color={T.steel} value="14.2 mL" />
            <Stat label="COST" color={T.sage} value="$0.61" />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <GhostBtn icon={FileDown}>STL</GhostBtn>
            <PrimaryBtn icon={PrinterIcon}>Slice for {printer.model}</PrimaryBtn>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// LAYOUT HELPERS
// ---------------------------------------------------------------------------
function Panel({ children, pad = 16 }) {
  return (
    <div
      style={{
        background: T.panel, border: `0.5px solid ${T.border}`, borderRadius: 12,
        padding: pad, marginTop: 14,
      }}
    >
      {children}
    </div>
  );
}

function Banner({ color, fill, icon: Icon, spin, children }) {
  return (
    <div
      style={{
        display: "flex", gap: 10, alignItems: "center", padding: "11px 14px",
        borderRadius: 10, background: fill, border: `0.5px solid ${color}66`,
        color: T.text, fontSize: 12.5, marginBottom: 8,
      }}
    >
      <Icon size={16} color={color} className={spin ? "mf-spin" : undefined} style={{ flexShrink: 0 }} />
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  );
}

function Stat({ label, color, value }) {
  return (
    <div>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, color }}>{label}</div>
      <div style={{ fontSize: 16, fontFamily: MONO, color: T.text, marginTop: 3 }}>{value}</div>
    </div>
  );
}
