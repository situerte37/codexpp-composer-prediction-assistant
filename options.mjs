// SPDX-License-Identifier: LicenseRef-Situerte37-NonCommercial-1.0
// Copyright (c) 2026-2027 situerte37. Commercial use requires prior written permission.
// This module is called by the local extension runner. Only derived booleans
// leave this process. Never forward a filesystem error or a JSON parser trace.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

function summarize(data) {
  const profiles = Array.isArray(data?.relayProfiles) ? data.relayProfiles : [];
  const active = profiles.filter(profile => profile?.id === data?.activeRelayId);
  const direct = typeof data?.activeRelayId === "string" && data.activeRelayId.trim() !== "" &&
    data.relayProfilesEnabled === false && data.enhancementsEnabled === true &&
    active.length === 1 && active[0].relayMode === "official" && !active[0].officialMixApiKey;
  return {
    manual: direct && data.codexAppPredictionManual === true,
    cache: direct && data.codexAppPredictionCache === true
  };
}

export default function createBackend() {
  return {
    async predictionOptions() {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const base = process.env.CODEX_PLUS_STATE_DIR || join(homedir(), ".codex-session-delete");
          const body = await readFile(join(base, "settings.json"), "utf8");
          return summarize(JSON.parse(body.replace(/^\uFEFF/, "")));
        } catch {
          if (!attempt) await new Promise(done => setTimeout(done, 80));
        }
      }
      return { manual: false, cache: false };
    }
  };
}
