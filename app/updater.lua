local integrity = require 'integrity'

local TYPES = { lua = true, js = true, css = true, png = true, woff2 = true, wav = true, txt = true }
local MAX_FILE = 2 * 1024 * 1024

local updater = {}

local function numbers(version)
    local major, minor, patch = tostring(version):match('^(%d+)%.(%d+)%.(%d+)$')
    if not major then return nil end
    return tonumber(major) * 1e8 + tonumber(minor) * 1e4 + tonumber(patch)
end

local function acceptable(file)
    local path = type(file) == 'table' and file.path
    if type(path) ~= 'string' or type(file.sha256) ~= 'string' or not file.sha256:match('^%x+$') then return false end
    return #file.sha256 == 64 and path:match('^[%w_%-%./]+$') and not path:find('..', 1, true)
        and path:sub(1, 1) ~= '/' and TYPES[path:match('%.(%w+)$')]
end

local function readFile(path)
    local handle = io.open(path, 'rb')
    if not handle then return nil end
    local data = handle:read('*a')
    handle:close()
    return data
end

local function writeFile(directory, path, data)
    local folder = directory
    for name in path:gmatch('([^/]+)/') do
        folder = folder .. name .. '\\'
        if not doesDirectoryExist(folder) then createDirectory(folder) end
    end
    local handle = io.open(directory .. path:gsub('/', '\\'), 'wb')
    if not handle then return false end
    local written = handle:write(data)
    handle:close()
    return written ~= nil
end

function updater.newer(version, current, blocked)
    local next, now = numbers(version), numbers(current)
    return next ~= nil and now ~= nil and next > now and version ~= blocked
end

function updater.fetch(app, api, request)
    if not numbers(app.version) then return nil end
    local status, release = request { url = api '/game/client/release' }
    if status ~= 200 or type(release.manifest) ~= 'string' then return nil end
    if not integrity.verify(release.manifest, release.signature) then return nil, 'подпись не подходит' end

    local ok, manifest = pcall(decodeJson, release.manifest)
    if not ok or not updater.newer(manifest.version, app.version, app.blocked) then return nil end

    local target = app.root .. manifest.version .. '\\'
    if not doesDirectoryExist(target) then createDirectory(target) end
    for _, file in ipairs(manifest.files) do
        if not acceptable(file) then return nil, 'лишний файл в обновлении' end
        local data = readFile(app.root .. app.version .. '\\' .. file.path:gsub('/', '\\'))
        if not data or integrity.sha256(data) ~= file.sha256 then
            status, data = request { url = api('/game/client/release/files/' .. file.sha256), raw = true, timeout = 60 }
            if status ~= 200 or #data > MAX_FILE or integrity.sha256(data) ~= file.sha256 then
                return nil, 'файл повреждён: ' .. file.path
            end
        end
        if not writeFile(target, file.path, data) then return nil, 'не записать ' .. file.path end
    end
    return manifest.version
end

return updater
