
local API_URL   = "https://online-update.42web.io/api/update.php"
local API_TOKEN = "abd7daf4101cc3a0130595897fdd89d8cd5aa0d38ef1d353"              -- leave blank if you didn't set a token in Admin > Settings
local CURRENT_VERSION_CODE = 1    -- <-- set this to your app's current version_code

require "import"
import "android.graphics.drawable.ColorDrawable"
import "java.net.URL"
import "java.io.File"
import "java.io.FileOutputStream"

local function buildCheckUrl()
  local url = API_URL .. "?version_code=" .. tostring(CURRENT_VERSION_CODE) .. "&channel=stable"
  if API_TOKEN ~= "" then
    url = url .. "&token=" .. API_TOKEN
  end
  return url
end

download_Layout={
  LinearLayout;
  orientation='vertical';
  layout_width='fill';
  layout_height='fill';
  background='';
  {
    CardView;
    layout_gravity='center';
    elevation='2dp';
    layout_width='90%w';
    CardBackgroundColor='#ffffffff';
    layout_height='50%w';
    radius='10dp';
    {
      LinearLayout;
      orientation='vertical';
      layout_width='fill';
      layout_height='fill';
      background='';
      {
        LinearLayout;
        orientation='vertical';
        layout_width='fill';
        background='';
        {
          CardView;
          layout_margin='';
          elevation='';
          layout_width='fill';
          CardBackgroundColor='#ffffffff';
          layout_height='50dp';
          radius='';
          {
            TextView;
            layout_width='fill';
            layout_height='fill';
            gravity='center';
            textColor='#af000000';
            text='New version found';
            textSize='20dp';
          };
        };
        {
          LinearLayout;
          layout_width="fill";
          layout_height="fill";
          orientation="vertical";
          {
            CardView;
            layout_height="3dp";
            id="button";
            layout_gravity="center";
            radius="28dp";
            CardElevation="4dp";
            layout_margin="16dp";
            layout_width="300dp";
            CardBackgroundColor='#ccccff';
            {
              TextView;
              id="jv";
              background="#f100e5";
              layout_height="fill";
            };
          };
          {
            TextView;
            layout_marginLeft='10dp';
            layout_gravity='center';
            text="";
            layout_width="fill";
            id="text";
          };
          {
            TextView;
            layout_marginLeft='10dp';
            layout_gravity='center';
            text="";
            layout_width="fill";
            id="notes";
            textSize='11dp';
            textColor='#88000000';
          };
          {
            CardView;
            layout_height="40dp";
            id="bu";
            CardElevation="4dp";
            layout_marginLeft="16dp";
            layout_width="70dp";
            background="#3333ff";
            {
              CardView;
              layout_height="fill";
              layout_marginRight='2dp';
              layout_marginTop='2dp';
              layout_marginLeft="2dp";
              layout_marginBottom='2dp';
              layout_width="fill";
              background="#ffffff";
              {
                TextView;
                layout_gravity='center';
                id="text2";
                text="Download";
                textSize='12dp';
                textColor='#3333ff';
              };
            };
          };
        };
      };
    };
  };
};

-- ---------------------------------------------------------
-- Resumable download with HTTP Range support.
-- If a partial file already exists on disk, resume from there.
-- ---------------------------------------------------------
function xdc(url, path)
  local existingLen = 0
  local existing = File(path)
  if existing.exists() then
    existingLen = existing.length()
  end

  local ur = URL(url)
  local con = ur.openConnection()
  if existingLen > 0 then
    con.setRequestProperty("Range", "bytes=" .. tostring(existingLen) .. "-")
  end
  con.connect()

  local status = con.getResponseCode()
  local append = (status == 206 and existingLen > 0)  -- 206 = Partial Content, server honored Range

  local co = con.getContentLength()
  local total = co
  if append then
    total = existingLen + co
  end

  local is = con.getInputStream()
  local bs = byte[1048576]
  local wj = FileOutputStream(path, append)

  local read = append and existingLen or 0
  local len = is.read(bs)
  while len ~= -1 do
    wj.write(bs, 0, len)
    read = read + len
    pcall(call, "ding", read, total, len)
    len = is.read(bs)
  end
  wj.close()
  is.close()
  pcall(call, "dstop", total)
  activity.installApk(path)
end

function download(url, path)
  a = thread(xdc, url, path)
end

-- ---------------------------------------------------------
-- Check the update API and populate the dialog
-- ---------------------------------------------------------
Http.get(buildCheckUrl(), nil, "utf8", nil, function(code, content, cookie, header)
  local ok, data = pcall(json.decode, content)
  if not ok or not data or data.success == false then
    -- No update available, maintenance mode, or request failed - do nothing.
    if dialog1 ~= nil then dialog1.dismiss() end
    return
  end

  if data.update_available == false then
    -- Already on the latest version.
    if dialog1 ~= nil then dialog1.dismiss() end
    return
  end

  -- Show dialog only once we know there's an update
  dialog = AlertDialog.Builder(this)
  dialog1 = dialog.show()
  dialog1.getWindow().setContentView(loadlayout(download_Layout))
  dialog1.setCanceledOnTouchOutside(not data.force_update)
  dialog1.setCancelable(not data.force_update)
  dialog1.getWindow().setBackgroundDrawable(ColorDrawable(0x00000000))

  local sizeText = data.apk_size or ""
  text.Text = "Latest: " .. tostring(data.latest_version) .. "  (" .. sizeText .. ")"

  local notesLines = {}
  if data.release_notes then
    for _, n in ipairs(data.release_notes) do
      table.insert(notesLines, "• " .. n)
    end
  end
  notes.Text = table.concat(notesLines, "\n")

  local downloadUrl = data.download
  local path = "/storage/emulated/0/New_Update.apk"

  bu.onClick = function()
    if text2.Text == "Download" then
      download(downloadUrl, path)
    elseif text2.Text == "Installation" then
      activity.installApk(path)
    else
      activity.finish()
    end
  end
end)

-- ---------------------------------------------------------
-- Progress callbacks (unchanged formatting logic)
-- ---------------------------------------------------------
function ding(a, b, c)
  local s, ss
  if a >= 1024*1024 and a <= (1024*1024*1024)-1 then
    s = string.format('%.2f', (a/1024)/1024) .. "mb"
  elseif a >= 1024 and a <= (1024*1024)-1 then
    s = string.format('%.2f', a/1024) .. "kb"
  elseif a <= 1023 then
    s = string.format('%.2f', a) .. "k"
  else
    s = string.format('%.2f', a/(1024*1024*1024)) .. "G"
  end

  if b >= 1024*1024 and b <= (1024*1024*1024)-1 then
    ss = string.format('%.2f', (b/1024)/1024) .. "mb"
  elseif b >= 1024 and b <= (1024*1024)-1 then
    ss = string.format('%.2f', b/1024) .. "kb"
  elseif b <= 1023 then
    ss = string.format('%.2f', b) .. "k"
  else
    ss = string.format('%.2f', b/(1024*1024*1024)) .. "G"
  end

  jv.Width = 965*(a/b)
  text.Text = s .. "/" .. ss
  text2.Text = string.format('%.2f', (a/b*100)) .. "%"
end

function dstop(c)
  text2.Text = "Installation"
end

return
