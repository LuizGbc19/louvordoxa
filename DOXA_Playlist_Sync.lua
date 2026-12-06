-- DOXA_Playlist_Sync.lua (v3.1)
-- 1. Aplica automaticamente o padrao DOXA em cada aba aberta:
--    * R (+1.0): Guia, Metronome, Vozes (Vocals / Background Vocals) e Piano
--    * L (-1.0): Demais instrumentos (Bateria, Baixo, Violao, Guitarra, Keys, Continuous Pad, Strings...)
--    * Centro (0.0): Pastas (BATERIA, INSTRUMENTOS COM TRASTES, TECLADOS) para preservar L/R dos filhos
-- 2. Conecta automaticamente a track "Holyrics MIDI" na porta loopMIDI do Windows.
-- 3. Sincroniza nomes das abas (Playlist), dispara notas MIDI p/ Holyrics, envia a track "Lyrics" ao vivo e executa Fade Out (5s).

local last_tabs_payload = ""
local last_lyrics_payload = ""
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
  -- NUNCA confundir "Holyrics MIDI" (que contem "lyric") com a track "Lyrics"!
  if is_holyrics_midi_track(low) then return false end
  return (low == "lyrics") or (low:find("lyric") ~= nil) or (low:find("letra") ~= nil)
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
      -- Conecta automaticamente na porta loopMIDI + monitoramento seguro (nunca grava)
      if midi_out_idx >= 0 then
        reaper.SetMediaTrackInfo_Value(tr, "I_MIDIHWOUT", midi_out_idx * 32)
      end
      reaper.SetMediaTrackInfo_Value(tr, "I_RECINPUT", 6080)
      reaper.SetMediaTrackInfo_Value(tr, "I_RECMODE", 2)
      reaper.SetMediaTrackInfo_Value(tr, "I_RECMON", 1)
      reaper.SetMediaTrackInfo_Value(tr, "I_RECARM", 1)
      reaper.SetMediaTrackInfo_Value(tr, "D_PAN", 0.0)
    elseif is_lyrics_track(low) then
      -- Track de letra nao envia audio
      reaper.SetMediaTrackInfo_Value(tr, "B_MAINSEND", 0)
    elseif folder_depth == 1 then
      -- Pastas (ex: BATERIA, TRASTES, TECLADOS) ficam no Centro (0.0) para nao anular o R do Piano / L do Keys
      reaper.SetMediaTrackInfo_Value(tr, "D_PAN", 0.0)
    else
      if is_right_pan_track(low) then
        reaper.SetMediaTrackInfo_Value(tr, "D_PAN", 1.0)
      else
        reaper.SetMediaTrackInfo_Value(tr, "D_PAN", -1.0)
      end
    end
  end
end

local function get_project_tabs()
  local current_proj = reaper.EnumProjects(-1, "")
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
  return table.concat(items, "|"), current_proj
end

local function encode_lyric_text(txt)
  if not txt or txt == "" then return "" end
  local s = txt:gsub("\r\n", "\n"):gsub("\r", "\n"):gsub("\t", " ")
  s = s:gsub("|||", " ")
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
    local pos = ((play_state & 1) == 1) and reaper.GetPlayPosition() or reaper.GetCursorPosition()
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
    -- Se o usuario parou manualmente, restaura volume na hora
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
      -- Curva musical suave
      local factor = (1.0 - t) * (1.0 - t)
      reaper.SetMediaTrackInfo_Value(master, "D_VOL", fade_state.orig_vol * factor)
    end
  else
    -- Aguarda 180ms apos o Stop e restaura o Master para o volume original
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

  -- Iniciar Fade Out de 5 segundos + Stop + Restaurar Master
  local fade_req = reaper.GetExtState("DOXA_PLAYLIST", "FADEOUT")
  if fade_req and fade_req ~= "" then
    reaper.SetExtState("DOXA_PLAYLIST", "FADEOUT", "", false)
    local dur = tonumber(fade_req) or 5.0
    if dur < 0.5 then dur = 5.0 end
    local master = reaper.GetMasterTrack(0)
    if master then
      if fade_state then
        -- Se apertar novamente durante o fade, para imediatamente e restaura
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

local function loop()
  local tabs_payload, current_proj = get_project_tabs()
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

  update_live_lyrics()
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
  reaper.DeleteExtState("DOXA_PLAYLIST", "MIDI_TRIG", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "APPLY_STD", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "FADEOUT", false)
  reaper.DeleteExtState("DOXA_PLAYLIST", "FADEOUT_STATE", false)
end)

loop()
