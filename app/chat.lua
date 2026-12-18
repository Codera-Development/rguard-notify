local winstr = require 'winstr'

local LIMIT, MAX_LINES = 96, 3

local chat = {}

local function length(text)
    return select(2, text:gsub('[^\128-\191]', ''))
end

function chat.lines(prefix, parts)
    local out = {}
    for _, part in ipairs(parts) do out[#out + 1] = part.text end
    local source = (prefix .. table.concat(out)):gsub('[\240-\247][\128-\191]+', ''):gsub('{', '('):gsub('}', ')')

    local lines, line = {}, ''
    for word in source:gmatch('%S+') do
        if line ~= '' and length(line) + 1 + length(word) > LIMIT then
            if #lines + 1 == MAX_LINES then
                lines[#lines + 1] = line .. '…'
                return lines
            end
            lines[#lines + 1] = line
            line = ''
        end
        line = line == '' and word or line .. ' ' .. word
    end
    lines[#lines + 1] = line
    return lines
end

function chat.print(prefix, parts)
    for index, line in ipairs(chat.lines(prefix, parts)) do
        local color = index == 1 and '{FF6257}[RG] {FFFFFF}' or '{FFFFFF}'
        sampAddChatMessage(winstr.cp1251(color .. line), -1)
    end
end

return chat
