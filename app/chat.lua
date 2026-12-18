local winstr = require 'winstr'

local LIMIT, MAX_LINES = 96, 3
local WHITE, GREY, YELLOW = '{FFFFFF}', '{A6A6A6}', '{FFE000}'

local chat = {}

local function length(text)
    return select(2, text:gsub('[^\128-\191]', ''))
end

local function clean(text)
    return (text:gsub('[\240-\247][\128-\191]+', ''):gsub('{', '('):gsub('}', ')'))
end

local function words(segments)
    local out, glued = {}, false
    for _, segment in ipairs(segments) do
        local text = clean(segment.text)
        for space, word in text:gmatch('(%s*)(%S+)') do
            local piece = { text = word, color = segment.color }
            if glued and space == '' then
                table.insert(out[#out], piece)
            else
                out[#out + 1] = { piece }
            end
            glued = true
        end
        if text:find('%s$') then glued = false end
    end
    return out
end

function chat.lines(segments)
    local lines, line, size, color = {}, '', 0, nil
    for _, word in ipairs(words(segments)) do
        local width = 0
        for _, piece in ipairs(word) do width = width + length(piece.text) end
        if size > 0 and size + 1 + width > LIMIT then
            if #lines + 1 == MAX_LINES then
                lines[#lines + 1] = line .. '…'
                return lines
            end
            lines[#lines + 1] = line
            line, size, color = '', 0, nil
        end
        if size > 0 then line, size = line .. ' ', size + 1 end
        for _, piece in ipairs(word) do
            if piece.color ~= color then line, color = line .. piece.color, piece.color end
            line = line .. piece.text
        end
        size = size + width
    end
    lines[#lines + 1] = line
    return lines
end

local function say(lines)
    for _, line in ipairs(lines) do sampAddChatMessage(winstr.cp1251(line), -1) end
end

function chat.print(text)
    say(chat.lines { { text = '[RG] ', color = GREY }, { text = text, color = WHITE } })
end

function chat.mention(item, nick)
    local place = item.system.name
    if item.chat == 'main' then place = place == '' and 'основная' or place .. ', основная' end

    local plate = nick and '@' .. nick
    local segments = { { text = '[RG] ', color = GREY }, { text = item.sender.name, color = WHITE } }
    if place ~= '' then segments[#segments + 1] = { text = ' (' .. place .. ')', color = GREY } end
    segments[#segments + 1] = { text = ': ', color = WHITE }
    local start = #segments + 1
    for _, part in ipairs(item.parts) do
        local personal = part.me and item.kind == 'personal'
        segments[#segments + 1] = {
            text = personal and plate or part.text,
            color = part.me and not (personal and plate) and YELLOW or WHITE,
        }
    end
    local lines = chat.lines(segments)
    local missing = plate and (item.kind == 'reply' or item.kind == 'personal')
        and not table.concat(lines, ' '):find(plate, 1, true)
    if missing then
        table.insert(segments, start, { text = plate .. ' ', color = WHITE })
        lines = chat.lines(segments)
    end
    say(lines)
end

return chat
