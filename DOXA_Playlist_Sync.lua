-- DOXA_Playlist_Sync.lua (v3.9)
-- 1. Aplica automaticamente o padrao DOXA em cada aba aberta:
--    * R (+1.0): Guia, Metronome, Vozes (Vocals / Background Vocals) e Piano
--    * L (-1.0): Demais instrumentos (Bateria, Baixo, Violao, Guitarra, Keys, Continuous Pad, Strings...)
--    * Centro (0.0): Pastas (BATERIA, INSTRUMENTOS COM TRASTES, TECLADOS) para preservar L/R dos filhos
-- 2. Conecta automaticamente a track "Holyrics MIDI" na porta loopMIDI do Windows.
-- 3. Sincroniza nomes das abas (Playlist), dispara notas MIDI p/ Holyrics, envia a track "Lyrics" ao vivo,
--    executa Fade Out (5s), faz Loop de Regiao SEM voltar o cursor, e envia cifras .txt locais p/ o Teleprompter do Remote.

local last_tabs_payload = ""
local last_lyrics_payload = ""
local last_proj_len_payload = ""
local last_chord_proj = nil
local configured_projects = {}
local pending_note_offs = {}

local fade_state = nil -- { start_time, duration, orig_vol, stopping, stop_time }

local function normalize_str(s)
  return (s or ""):lower()
end

local function find_loopmidi_out_index()
  local count = reaper.GetNumMIDIOutputs()
  local fallback = -1
  for i = 0, count - 1 do
    local ok, name = reaper.GetMIDIOutputName(i, "")
    if ok and name then
      local low = name:lower()
      if low:find("holyrics") or low:find("loopmidi") or low:find("loopbe") or low:find("iac") then
        return i
      end
      if fallback < 0 and low:find("midi") then
        fallback = i
      end
    end
  end
  return fallback
end

local function is_right_pan_track(low)
  if low:find("metronom") or low:find("click") then return true end
  if low:find("guia") or low:find("guide") or low:find("cue") or low:find("regenc") then return true end
  if low:find("vocal") or low:find("voz") or low:find("bgv") or low:find("back") or low:find("coro") or low:find("choir") then return true end
  if low:find("piano") then return true end
  return false
end

local function is_holyrics_midi_track(low)
  return (low:find("holyrics") ~= nil) or (low:find("midi") ~= nil)
end

local function is_lyrics_track(low)
  if is_holyrics_midi_track(low) then return false end
  return (low == "lyrics") or (low:find("lyric") ~= nil) or (low:find("letra") ~= nil)
end

local function fix_truncated_audio_items()
  local _, projfn = reaper.EnumProjects(-1, "")
  -- Nao altera projetos de Medley (onde os cortes sao intencionais)
  if projfn and projfn:lower():find("medley") then return end

  local num_tracks = reaper.CountTracks(0)
  local changed = false
  for i = 0, num_tracks - 1 do
    local tr = reaper.GetTrack(0, i)
    local _, tname = reaper.GetTrackName(tr)
    local low = normalize_str(tname)
    if not is_holyrics_midi_track(low) and not is_lyrics_track(low) then
      local cnt = reaper.CountTrackMediaItems(tr)
      if cnt == 1 then
        local item = reaper.GetTrackMediaItem(tr, 0)
        local is_loop = reaper.GetMediaItemInfo_Value(item, "B_LOOPSRC")
        if is_loop == 0 then
          local take = reaper.GetActiveTake(item)
          if take and not reaper.TakeIsMIDI(take) then
            local soffs = reaper.GetMediaItemTakeInfo_Value(take, "D_STARTOFFS") or 0
            local playrate = reaper.GetMediaItemTakeInfo_Value(take, "D_PLAYRATE") or 1
            if soffs < 0.01 and playrate > 0 then
              local src = reaper.GetMediaItemTake_Source(take)
              if src then
                local src_len, is_qn = reaper.GetMediaSourceLength(src)
                if not is_qn and src_len and src_len > 1 then
                  local full_len = src_len / playrate
                  local cur_len = reaper.GetMediaItemInfo_Value(item, "D_LENGTH") or 0
                  if cur_len < (full_len - 0.15) then
                    reaper.SetMediaItemInfo_Value(item, "D_LENGTH", full_len)
                    changed = true
                  end
                end
              end
            end
          end
        end
      end
    end
  end
  if changed then reaper.UpdateArrange() end
end

local function apply_doxa_standard()
  local num_tracks = reaper.CountTracks(0)
  if num_tracks == 0 then return end

  local midi_out_idx = find_loopmidi_out_index()

  for i = 0, num_tracks - 1 do
    local tr = reaper.GetTrack(0, i)
    local _, tname = reaper.GetTrackName(tr)
    local low = normalize_str(tname)
    local folder_depth = reaper.GetMediaTrackInfo_Value(tr, "I_FOLDERDEPTH")

    if is_holyrics_midi_track(low) then
      if midi_out_idx >= 0 then
        reaper.SetMediaTrackInfo_Value(tr, "I_MIDIHWOUT", midi_out_idx * 32)
      end
      reaper.SetMediaTrackInfo_Value(tr, "I_RECINPUT", 6080)
      reaper.SetMediaTrackInfo_Value(tr, "I_RECMODE", 2)
      reaper.SetMediaTrackInfo_Value(tr, "I_RECMON", 1)
      reaper.SetMediaTrackInfo_Value(tr, "I_RECARM", 1)
      reaper.SetMediaTrackInfo_Value(tr, "D_PAN", 0.0)
    elseif is_lyrics_track(low) then
      reaper.SetMediaTrackInfo_Value(tr, "B_MAINSEND", 0)
    elseif folder_depth == 1 then
      reaper.SetMediaTrackInfo_Value(tr, "D_PAN", 0.0)
    else
      if is_right_pan_track(low) then
        reaper.SetMediaTrackInfo_Value(tr, "D_PAN", 1.0)
      else
        reaper.SetMediaTrackInfo_Value(tr, "D_PAN", -1.0)
      end
    end
  end
  fix_truncated_audio_items()
end

local function get_project_tabs()
  local current_proj, current_fn = reaper.EnumProjects(-1, "")
  local items = {}
  local idx = 0
  while true do
    local proj, projfn = reaper.EnumProjects(idx, "")
    if not proj then break end
    local name = projfn:match("([^\\/]+)$") or ("Projeto " .. (idx + 1))
    name = name:gsub("%.[rR][pP][pP]$", "")
    name = name:gsub("[|%c]", " ")
    local is_active = (proj == current_proj) and "1" or "0"
    table.insert(items, idx .. ":" .. is_active .. ":" .. name)
    idx = idx + 1
  end
  return table.concat(items, "|"), current_proj, current_fn
end

local function read_text_file(path)
  local f = io.open(path, "rb")
  if not f then return nil end
  local content = f:read("*a")
  f:close()
  if not content or content == "" then return nil end
  -- Remove UTF-8 BOM se existir
  content = content:gsub("^\239\187\191", "")
  return content
end

local function norm_chord_match(s)
  local r = (s or ""):lower()
  r = r:gsub("^%s*vs_doxa_", "")
  r = r:gsub("^%s*%d+[%s%-_%.%)]*", "")
  r = r:gsub("%.[rR][pP][pP]$", "")
  r = r:gsub("%.[tT][xX][tT]$", "")
  r = r:gsub("%s*%([a-g][#b]?m?[^%)]*%)%s*$", "")
  r = r:gsub("%s*%([^%)]*bpm[^%)]*%)%s*$", "")
  r = r:gsub("[^a-z0-9]+", " ")
  r = r:gsub("^%s+", ""):gsub("%s+$", "")
  return r
end

local function scan_folder_for_chord_txt(folder_path, target_variants)
  if not folder_path or folder_path == "" then return nil end
  local sep = folder_path:find("\\") and "\\" or "/"
  local best_file = nil
  local best_score = 0
  local idx = 0
  while true do
    local fn = reaper.EnumerateFiles(folder_path, idx)
    if not fn then break end
    if fn:lower():match("%.txt$") and not fn:lower():find("holyrics") then
      local fn_norm = norm_chord_match(fn)
      if fn_norm ~= "" then
        for _, tv in ipairs(target_variants) do
          if tv ~= "" then
            local sc = 0
            if fn_norm == tv then
              sc = 100
            elseif #fn_norm >= 4 and #tv >= 4 then
              if tv:find(fn_norm, 1, true) or fn_norm:find(tv, 1, true) then
                local minl = math.min(#fn_norm, #tv)
                local maxl = math.max(#fn_norm, #tv)
                if (minl / maxl) >= 0.45 then
                  sc = math.floor(55 + (minl / maxl) * 35)
                end
              end
            end
            if sc > best_score then
              best_score = sc
              best_file = folder_path .. sep .. fn
            end
          end
        end
      end
    end
    idx = idx + 1
  end
  if best_file then return read_text_file(best_file) end
  return nil
end

local function find_and_publish_chord_txt(projfn)
  if not projfn or projfn == "" then
    reaper.SetExtState("DOXA_PLAYLIST", "CHORD_TXT", "", false)
    return
  end

  local sep = projfn:find("\\") and "\\" or "/"
  local dir = projfn:match("^(.*)[\\/][^\\/]+$") or ""
  local base = (projfn:match("([^\\/]+)$") or ""):gsub("%.[rR][pP][pP]$", "")
  local parent_dir = dir:match("^(.*)[\\/][^\\/]+$") or ""
  local clean_base = base:gsub("^VS_DOXA_", ""):gsub("^%d+[%s%-_%.]+", "")
  local no_key = clean_base:gsub("%s*%([A-Ga-g][#b]?m?[^%)]*%)%s*$", ""):gsub("%s+$", "")

  -- Gera variantes de busca: nome completo, lado esquerdo do hifen e lado direito (ex: "Get Worship - Maravilhoso" -> "Maravilhoso")
  local variants = {}
  local function add_var(v)
    local nv = norm_chord_match(v)
    if nv ~= "" then
      for _, ex in ipairs(variants) do if ex == nv then return end end
      table.insert(variants, nv)
    end
  end
  add_var(no_key)
  local part_a, part_b = no_key:match("^(.-)%s+%-%s+(.+)$")
  if part_b then add_var(part_b) end
  if part_a then add_var(part_a) end

  local folder_names = { "Cifras", "CIFRAS", "CIFRA", "Cifra", "cifras", "cifra" }
  local candidates = {
    dir .. sep .. base .. ".txt",
    dir .. sep .. clean_base .. ".txt",
    dir .. sep .. no_key .. ".txt",
    dir .. sep .. "cifra.txt",
    dir .. sep .. "Cifra.txt"
  }
  for _, fn in ipairs(folder_names) do
    table.insert(candidates, dir .. sep .. fn .. sep .. base .. ".txt")
    table.insert(candidates, dir .. sep .. fn .. sep .. clean_base .. ".txt")
    table.insert(candidates, dir .. sep .. fn .. sep .. no_key .. ".txt")
    if part_b then table.insert(candidates, dir .. sep .. fn .. sep .. part_b .. ".txt") end
    if part_a then table.insert(candidates, dir .. sep .. fn .. sep .. part_a .. ".txt") end
    if parent_dir ~= "" then
      table.insert(candidates, parent_dir .. sep .. fn .. sep .. base .. ".txt")
      table.insert(candidates, parent_dir .. sep .. fn .. sep .. clean_base .. ".txt")
      table.insert(candidates, parent_dir .. sep .. fn .. sep .. no_key .. ".txt")
      if part_b then table.insert(candidates, parent_dir .. sep .. fn .. sep .. part_b .. ".txt") end
      if part_a then table.insert(candidates, parent_dir .. sep .. fn .. sep .. part_a .. ".txt") end
    end
  end

  local txt = nil
  for _, p in ipairs(candidates) do
    txt = read_text_file(p)
    if txt then break end
  end

  -- Busca inteligente (varre arquivos .txt nas pastas Cifras / CIFRA / pasta do projeto)
  if not txt then
    local search_dirs = {}
    for _, fn in ipairs(folder_names) do
      table.insert(search_dirs, dir .. sep .. fn)
      if parent_dir ~= "" then table.insert(search_dirs, parent_dir .. sep .. fn) end
    end
    table.insert(search_dirs, dir)
    for _, sd in ipairs(search_dirs) do
      txt = scan_folder_for_chord_txt(sd, variants)
      if txt then break end
    end
  end

  if txt then
    if #txt > 32000 then txt = txt:sub(1, 32000) end
    local enc = txt:gsub("\r\n", "\n"):gsub("\r", "\n"):gsub("\t", "    "):gsub("\n", "\\n")
    reaper.SetExtState("DOXA_PLAYLIST", "CHORD_TXT", enc, false)
  else
    reaper.SetExtState("DOXA_PLAYLIST", "CHORD_TXT", "", false)
  end
end

local function encode_lyric_text(txt)
  if not txt or txt == "" then return "" end
  local s = txt:gsub("\r\n", "\n"):gsub("\r", "\n"):gsub("\t", " ")
  -- Remove marcadores entre colchetes ([Refrao], [Verso], []) e barras invertidas soltas (\)
  s = s:gsub("%b[]", "")
  s = s:gsub("\\%s*\n", "\n")
  s = s:gsub("\\%s*$", "")
  s = s:gsub("\\", "")
  s = s:gsub("|||", " ")
  s = s:gsub("^%s+", ""):gsub("%s+$", "")
  s = s:gsub("\n", "\\n")
  return s
end

local function get_item_lyric_text(item)
  local _, notes = reaper.GetSetMediaItemInfo_String(item, "P_NOTES", "", false)
  if notes and notes:match("%S") then
    return notes
  end
  local take = reaper.GetActiveTake(item)
  if take then
    local _, tname = reaper.GetSetMediaItemTakeInfo_String(take, "P_NAME", "", false)
    if tname and tname:match("%S") and not tname:lower():match("%.mid$") then
      return tname
    end
  end
  return ""
end

local function update_live_lyrics()
  local num_tracks = reaper.CountTracks(0)
  local lyrics_tr = nil
  for i = 0, num_tracks - 1 do
    local tr = reaper.GetTrack(0, i)
    local _, tname = reaper.GetTrackName(tr)
    if is_lyrics_track(normalize_str(tname)) then
      lyrics_tr = tr
      break
    end
  end

  local payload = ""
  if lyrics_tr then
    local play_state = reaper.GetPlayState()
    local pos = ((play_state & 1) == 1) and (reaper.GetPlayPosition() + 0.12) or reaper.GetCursorPosition()
    local item_cnt = reaper.CountTrackMediaItems(lyrics_tr)
    local cur_txt = ""
    local next_txt = ""
    local cur_idx = -1

    for i = 0, item_cnt - 1 do
      local it = reaper.GetTrackMediaItem(lyrics_tr, i)
      local st = reaper.GetMediaItemInfo_Value(it, "D_POSITION")
      local len = reaper.GetMediaItemInfo_Value(it, "D_LENGTH")
      if pos >= (st - 0.05) and pos < (st + len) then
        cur_txt = get_item_lyric_text(it)
        cur_idx = i
        break
      elseif st > pos then
        next_txt = get_item_lyric_text(it)
        break
      end
    end

    if cur_idx >= 0 and (cur_idx + 1) < item_cnt then
      local nxt = reaper.GetTrackMediaItem(lyrics_tr, cur_idx + 1)
      next_txt = get_item_lyric_text(nxt)
    end

    payload = encode_lyric_text(cur_txt) .. "|||" .. encode_lyric_text(next_txt)
  end

  if payload ~= last_lyrics_payload then
    reaper.SetExtState("DOXA_PLAYLIST", "LYRICS", payload, false)
    last_lyrics_payload = payload
  end
end

local function process_fade_out()
  if not fade_state then return end
  local master = reaper.GetMasterTrack(0)
  if not master then fade_state = nil return end

  local now = reaper.time_precise()

  if not fade_state.stopping then
    local play_state = reaper.GetPlayState()
    if (play_state & 1) == 0 then
      reaper.SetMediaTrackInfo_Value(master, "D_VOL", fade_state.orig_vol)
      reaper.SetExtState("DOXA_PLAYLIST", "FADEOUT_STATE", "", false)
      fade_state = nil
      return
    end

    local t = (now - fade_state.start_time) / fade_state.duration
    if t >= 1.0 then
      reaper.SetMediaTrackInfo_Value(master, "D_VOL", 0.0)
      reaper.OnStopButton()
      fade_state.stopping = true
      fade_state.stop_time = now
    else
      local factor = (1.0 - t) * (1.0 - t)
      reaper.SetMediaTrackInfo_Value(master, "D_VOL", fade_state.orig_vol * factor)
    end
  else
    if (now - fade_state.stop_time) >= 0.18 then
      reaper.SetMediaTrackInfo_Value(master, "D_VOL", fade_state.orig_vol)
      reaper.SetExtState("DOXA_PLAYLIST", "FADEOUT_STATE", "", false)
      fade_state = nil
    end
  end
end

local function process_remote_commands()
  -- Reaplicar padrao L/R + MIDI manualmente via botao do Remote
  local apply_req = reaper.GetExtState("DOXA_PLAYLIST", "APPLY_STD")
  if apply_req and apply_req ~= "" then
    reaper.SetExtState("DOXA_PLAYLIST", "APPLY_STD", "", false)
    apply_doxa_standard()
  end

  -- Loop na Regiao Atual SEM mexer no playhead (continua tocando e da loop ao chegar no fim!)
  local loop_rgn = reaper.GetExtState("DOXA_PLAYLIST", "LOOP_RGN")
  if loop_rgn and loop_rgn ~= "" then
    reaper.SetExtState("DOXA_PLAYLIST", "LOOP_RGN", "", false)
    local st_s, en_s = loop_rgn:match("([%d%.]+):([%d%.]+)")
    local r_st = tonumber(st_s)
    local r_en = tonumber(en_s)
    if r_st and r_en and r_en > r_st then
      reaper.GetSet_LoopTimeRange(true, true, r_st, r_en, false)
      reaper.GetSetRepeat(1)
    end
  end

  -- Iniciar Fade Out de 5 segundos + Stop + Restaurar Master
  local fade_req = reaper.GetExtState("DOXA_PLAYLIST", "FADEOUT")
  if fade_req and fade_req ~= "" then
    reaper.SetExtState("DOXA_PLAYLIST", "FADEOUT", "", false)
    local dur = tonumber(fade_req) or 5.0
    if dur < 0.5 then dur = 5.0 end
    local master = reaper.GetMasterTrack(0)
    if master then
      if fade_state then
        reaper.OnStopButton()
        reaper.SetMediaTrackInfo_Value(master, "D_VOL", fade_state.orig_vol)
        reaper.SetExtState("DOXA_PLAYLIST", "FADEOUT_STATE", "", false)
        fade_state = nil
      else
        local orig_vol = reaper.GetMediaTrackInfo_Value(master, "D_VOL")
        if orig_vol < 0.01 then orig_vol = 1.0 end
        fade_state = {
          start_time = reaper.time_precise(),
          duration = dur,
          orig_vol = orig_vol,
          stopping = false,
          stop_time = 0
        }
        reaper.SetExtState("DOXA_PLAYLIST", "FADEOUT_STATE", "1", false)
      end
    end
  end

  -- Disparar nota MIDI para o Holyrics
  local trig = reaper.GetExtState("DOXA_PLAYLIST", "MIDI_TRIG")
  if trig and trig ~= "" then
    reaper.SetExtState("DOXA_PLAYLIST", "MIDI_TRIG", "", false)
    local ch_s, note_s, vel_s = trig:match("(%d+):(%d+):(%d+)")
    local ch = math.max(1, math.min(16, tonumber(ch_s) or 16))
    local note = math.max(0, math.min(127, tonumber(note_s) or 1))
    local vel = math.max(1, math.min(127, tonumber(vel_s) or 100))

    local status_on = 0x90 + (ch - 1)
    reaper.StuffMIDIMessage(0, status_on, note, vel)
    table.insert(pending_note_offs, {
      time = reaper.time_precise() + 0.12,
      ch = ch,
      note = note
    })
  end

  if #pending_note_offs > 0 then
    local now = reaper.time_precise()
    for i = #pending_note_offs, 1, -1 do
      local ev = pending_note_offs[i]
      if now >= ev.time then
        reaper.StuffMIDIMessage(0, 0x80 + (ev.ch - 1), ev.note, 0)
        table.remove(pending_note_offs, i)
      end
    end
  end
end


-- =========================================================================
-- AUDIO REATIVO VIA REAPER (PICOS REAIS DE KICK, SNARE E BATERIA)
-- Evita abrir microfone/driver no navegador (zero conflito com ASIO/WASAPI!)
-- =========================================================================
local drum_cache_proj = nil
local drum_cache_count = -1
local drum_kick_tracks = {}
local drum_snare_tracks = {}
local drum_bus_tracks = {}
local last_drum_payload = ""

local function rebuild_drum_track_cache()
  local cur_proj = reaper.EnumProjects(-1, "")
  local cnt = reaper.CountTracks(0)
  if cur_proj == drum_cache_proj and cnt == drum_cache_count then return end

  drum_cache_proj = cur_proj
  drum_cache_count = cnt
  drum_kick_tracks = {}
  drum_snare_tracks = {}
  drum_bus_tracks = {}

  for i = 0, cnt - 1 do
    local tr = reaper.GetTrack(0, i)
    local _, tname = reaper.GetTrackName(tr)
    local low = normalize_str(tname)

    if low:find("kick") or low:find("bumbo") then
      table.insert(drum_kick_tracks, tr)
    elseif low:find("snare") or low:find("caixa") then
      table.insert(drum_snare_tracks, tr)
    elseif low:find("bateria") or low:find("drum") or low:find("other kit") or low:find("toms") or low:find("hi%-hat") or low:find("cymbal") or low:find("perc") then
      table.insert(drum_bus_tracks, tr)
    end
  end
end

local function max_track_peak(track_list)
  local m = 0.0
  for i = 1, #track_list do
    local tr = track_list[i]
    if tr and reaper.ValidatePtr(tr, "MediaTrack*") then
      local p0 = reaper.Track_GetPeakInfo(tr, 0) or 0.0
      local p1 = reaper.Track_GetPeakInfo(tr, 1) or 0.0
      local p = (p0 > p1) and p0 or p1
      if p > m then m = p end
    end
  end
  return m
end

local function update_drum_peaks()
  local ps = reaper.GetPlayState()
  if (ps & 1) == 0 then
    if last_drum_payload ~= "0:0:0" then
      reaper.SetExtState("DOXA_PLAYLIST", "DRUM_PEAKS", "0:0:0", false)
      last_drum_payload = "0:0:0"
    end
    return
  end

  rebuild_drum_track_cache()

  local kick = max_track_peak(drum_kick_tracks)
  local snare = max_track_peak(drum_snare_tracks)
  local bus = max_track_peak(drum_bus_tracks)

  local master = reaper.GetMasterTrack(0)
  local m_peak = 0.0
  if master then
    local mp0 = reaper.Track_GetPeakInfo(master, 0) or 0.0
    local mp1 = reaper.Track_GetPeakInfo(master, 1) or 0.0
    m_peak = (mp0 > mp1) and mp0 or mp1
  end

  -- Fallback se nao houver tracks separadas de Kick/Snare: usa a track BATERIA ou o Master
  if #drum_kick_tracks == 0 then kick = (#drum_bus_tracks > 0) and bus or m_peak end
  if #drum_snare_tracks == 0 then snare = (#drum_bus_tracks > 0) and (bus * 0.85) or (m_peak * 0.8) end
  local energy = (bus > m_peak) and bus or m_peak

  -- Curva musical suave (0.000 a 1.000)
  kick = math.min(1.0, math.max(0.0, kick * 1.15))
  snare = math.min(1.0, math.max(0.0, snare * 1.15))
  energy = math.min(1.0, math.max(0.0, energy * 1.05))

  local payload = string.format("%.3f:%.3f:%.3f", kick, snare, energy)
  if payload ~= last_drum_payload then
    reaper.SetExtState("DOXA_PLAYLIST", "DRUM_PEAKS", payload, false)
    last_drum_payload = payload
  end
end

local function loop()
  local tabs_payload, current_proj, current_fn = get_project_tabs()
  if tabs_payload ~= last_tabs_payload then
    reaper.SetExtState("DOXA_PLAYLIST", "TABS", tabs_payload, false)
    last_tabs_payload = tabs_payload
  end

  -- Aplica automaticamente o padrao DOXA (L/R + loopMIDI) uma vez por projeto aberto
  if current_proj and not configured_projects[current_proj] then
    if reaper.CountTracks(0) > 0 then
      apply_doxa_standard()
      configured_projects[current_proj] = true
    end
  end

  -- Publica a cifra .txt local sempre que mudar de projeto/aba
  if current_proj ~= last_chord_proj then
    last_chord_proj = current_proj
    find_and_publish_chord_txt(current_fn)
  end

  -- Publica duracao total exata do projeto atual (para contagem regressiva no Remote e Painel)
  local proj_len = reaper.GetProjectLength(0) or 0
  local len_str = string.format("%.2f", proj_len)
  if len_str ~= last_proj_len_payload then
    reaper.SetExtState("DOXA_PLAYLIST", "PROJ_LEN", len_str, false)
    last_proj_len_payload = len_str
  end

  update_live_lyrics()
  update_drum_peaks()
  process_remote_commands()
  process_fade_out()
  reaper.defer(loop)
end

reaper.atexit(function()
  if fade_state then
    local master = reaper.GetMasterTrack(0)
    if master then reaper.SetMediaTrackInfo_Value(master, "D_VOL", fade_state.orig_vol) end
  end
  reaper.DeleteExtState("DOXA_PLAYLIST", "TABS", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "LYRICS", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "CHORD_TXT", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "MIDI_TRIG", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "APPLY_STD", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "LOOP_RGN", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "FADEOUT", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "FADEOUT_STATE", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "DRUM_PEAKS", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "PROJ_CMD", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "PROJ_STATE", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "PROJ_LEN", false)
  reaper.DeleteExtState("DOXA_STAGE_SYNC", "STATE", false)
end)

loop()
