-- Run with LuaJIT from the trusted PoB2 PoE2 directory. No build or character is loaded.
floor, ceil, abs = math.floor, math.ceil, math.abs
function LoadModule(name) return dofile(name .. ".lua") end
function copyTable(t)
  local copy = {}
  for k,v in pairs(t) do copy[k] = v end
  return copy
end
function round(v, digits)
  local scale = 10 ^ (digits or 0)
  return math.floor(v * scale + .5) / scale
end
function ConPrintf(fmt, ...) error(string.format(fmt, ...)) end
LoadModule("Data/Global")
data = LoadModule("Data/Misc")
-- PoB2 0.28 no longer initializes statLookups from Data/Misc. The application
-- loads it later through Modules/Data, so the standalone exporter must do so
-- before StatDescriber reads the global data table.
data.statLookups = LoadModule("Data/StatLookups")
LoadModule("Modules/CalcTools")
local describe = LoadModule("Modules/StatDescriber")
local skills = {}
local function unused() return {} end
for _, name in ipairs({"act_str","act_dex","act_int","sup_str","sup_dex","sup_int","other","minion"}) do
  LoadModule("Data/Skills/" .. name)(skills, unused, unused, unused)
end

local function extract(gem, skill)
  local level = gem.naturalMaxLevel or 1
  if not skill.levels[level] then level = 1 end
  local values = skill.levels[level] or {}
  local row = { name = gem.name, variantId = gem.variantId, level = level, description = skill.description,
    castTime = skill.castTime, cooldown = values.cooldown, mana = (values.cost or {}).Mana, crit = values.critChance,
    sections = {}, quality = {}, alternateQuality = {} }
  local function addEffect(effect)
    for _, set in ipairs(effect.statSets or {}) do
      local instance = { level = level, quality = 0 }
      local stats = calcLib.buildSkillInstanceStats(instance, effect, set)
      local lines = describe(stats, set.statDescriptionScope)
      local mult = (set.levels[level] or {}).baseMultiplier or (effect.levels[level] or {}).baseMultiplier
      if mult and mult > 0 then
        table.insert(lines, 1, string.format("Attack Damage: %d%%", round(mult * 100)))
      end
      if #lines > 0 then
        table.insert(row.sections, {title = set.label or effect.name, effects = lines})
      end
    end
  end
  addEffect(skill)
  local i = 1
  while gem["additionalGrantedEffectId"..i] do
    local other = skills[gem["additionalGrantedEffectId"..i]]
    if other then addEffect(other) end
    i = i + 1
  end
  local function quality(stats, target)
    for _, stat in ipairs(stats or {}) do
      local set = skill.statSets[((stat[3] or {})[1] or 0) + 1] or skill.statSets[1]
      if set then
        local lines = describe({ [stat[1]] = 20 * stat[2] }, set.statDescriptionScope, true)
        for _, line in ipairs(lines) do table.insert(target, line) end
      end
    end
  end
  quality(skill.qualityStats, row.quality)
  quality(skill.altQualityStats, row.alternateQuality)
  return row
end

local output = {}
for id, gem in pairs(LoadModule("Data/Gems")) do
  local skill = skills[gem.grantedEffectId]
  if skill then
    local ok, result = pcall(extract, gem, skill)
    if ok then output[id] = result
    elseif gem.name == "Blade Vortex" and result:find("degrees_per_second_to_degrees_2dp_if_required", 1, true) then
      -- PoB cannot format this particular unit yet. Require the full PoE2DB card at sync.
      output[id] = {name = gem.name, variantId = gem.variantId, requiresCard = true}
    else error(gem.name .. " " .. result) end
  end
end
local json = LoadModule("lua/dkjson").encode(output)
if arg and arg[1] then
  local file = assert(io.open(arg[1], "wb"))
  file:write(json)
  file:close()
end
return json
