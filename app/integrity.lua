local ffi = require 'ffi'

ffi.cdef [[
long __stdcall BCryptOpenAlgorithmProvider(void**, const wchar_t*, const wchar_t*, unsigned long);
long __stdcall BCryptHash(void*, const char*, unsigned long, const char*, unsigned long, unsigned char*, unsigned long);
long __stdcall BCryptImportKeyPair(void*, void*, const wchar_t*, void**, const char*, unsigned long, unsigned long);
long __stdcall BCryptVerifySignature(void*, void*, const unsigned char*, unsigned long, const char*, unsigned long, unsigned long);
]]

local bcrypt = ffi.load('bcrypt')
local winstr = require 'winstr'

local PUBLIC_KEY = '82aa0ecb7eff8583406d0c6a2d0efd341f91678f5fd098b6925551d386483634'
    .. 'ab13a8f789839d73b4488aa728065ecbc11bc4d5c9daeb209b39abd394fae17a'
local KEY_HEADER = 'ECS1\32\0\0\0'

local integrity = {}

local function unhex(text)
    return (text:gsub('..', function(pair) return string.char(tonumber(pair, 16)) end))
end

local function algorithm(name)
    local handle = ffi.new('void*[1]')
    assert(bcrypt.BCryptOpenAlgorithmProvider(handle, winstr.wide(name), nil, 0) == 0, name)
    return handle[0]
end

local function digest(data)
    local out = ffi.new('unsigned char[32]')
    assert(bcrypt.BCryptHash(algorithm('SHA256'), nil, 0, data, #data, out, 32) == 0, 'sha256')
    return out
end

function integrity.sha256(data)
    return (ffi.string(digest(data), 32):gsub('.', function(char) return ('%02x'):format(char:byte()) end))
end

function integrity.verify(data, signature)
    if type(signature) ~= 'string' or #signature ~= 128 or signature:find('%X') then return false end
    local key, blob = ffi.new('void*[1]'), KEY_HEADER .. unhex(PUBLIC_KEY)
    if bcrypt.BCryptImportKeyPair(algorithm('ECDSA_P256'), nil, winstr.wide('ECCPUBLICBLOB'), key, blob, #blob, 0) ~= 0 then
        return false
    end
    return bcrypt.BCryptVerifySignature(key[0], nil, digest(data), 32, unhex(signature), 64, 0) == 0
end

return integrity
