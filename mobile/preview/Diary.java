package com.wangkaiming.echodiary.preview;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.database.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.util.*;
import org.json.JSONArray;

public class Diary extends Activity {
  static final String ORIGIN="https://diary.invalid";
  static final String CHANNEL="capsules";
  static final String MIC="android.permission.RECORD_AUDIO", ALERT="android.permission.POST_NOTIFICATIONS";
  WebView web;
  PermissionRequest audio;
  ValueCallback<Uri[]> picker;
  int permissionId, exportId;
  byte[] exportData;

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
    getSystemService(NotificationManager.class).createNotificationChannel(
      new NotificationChannel(CHANNEL,"胶囊到期",NotificationManager.IMPORTANCE_DEFAULT));
    web=new WebView(this);
    web.setBackgroundColor(Color.rgb(246,245,239));
    web.setOnApplyWindowInsetsListener((v,insets)->{
      v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
        insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
      return insets;
    });
    setContentView(web);
    WebSettings settings=web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    web.setWebViewClient(new WebViewClient(){
      @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return true;}
      @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
        Uri u=req.getUrl();
        if (u.toString().startsWith(ORIGIN+"/") && !u.getPath().contains("..")) {
          String path=u.getPath().substring(1);
          String mime=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".png")?"image/png":"text/html";
          try {
            WebResourceResponse response=new WebResourceResponse(mime,mime.startsWith("image/")?null:"UTF-8",getAssets().open(path));
            response.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
              "default-src 'self'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'"));
            return response;
          } catch(IOException ignored){}
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Missing",null,null);
      }
    });
    web.setWebChromeClient(new WebChromeClient(){
      @Override public void onPermissionRequest(PermissionRequest r){
        if(!ORIGIN.equals(r.getOrigin().toString().replaceFirst("/$","")) || !Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) || audio!=null){r.deny();return;}
        if(granted(MIC)) r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else {audio=r;requestPermissions(new String[]{MIC},1);}
      }
      @Override public void onPermissionRequestCanceled(PermissionRequest r){if(audio==r)audio=null;}
      @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
        if(picker!=null) picker.onReceiveValue(null);
        picker=cb;
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,p.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
        try{startActivityForResult(i,3);}catch(Exception e){picker=null;cb.onReceiveValue(null);}
        return true;
      }
    });
    web.addJavascriptInterface(new Bridge(),"DiaryNative");
    web.loadUrl(ORIGIN+"/index.html");
  }
  boolean granted(String name){return checkSelfPermission(name)==PackageManager.PERMISSION_GRANTED;}
  void finishCall(int id,boolean ok){web.post(()->web.evaluateJavascript("window.echoResult("+id+","+ok+")",null));}
  @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
    if(code==1 && audio!=null){
      if(granted(MIC)) audio.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else audio.deny();
      audio=null;
    } else if(code==2) finishCall(permissionId,granted(ALERT));
  }
  @Override protected void onActivityResult(int code,int status,Intent intent){
    if(code==3 && picker!=null){
      Uri[] values=null;
      if(status==RESULT_OK && intent!=null){
        ClipData clips=intent.getClipData();
        if(clips!=null){
          values=new Uri[clips.getItemCount()];
          for(int n=0;n<values.length;n++) values[n]=clips.getItemAt(n).getUri();
        } else values=WebChromeClient.FileChooserParams.parseResult(status,intent);
      }
      picker.onReceiveValue(values);picker=null;
    } else if(code==4 && exportData!=null){
      final int id=exportId; final byte[] bytes=exportData; exportData=null;
      if(status!=RESULT_OK || intent==null){finishCall(id,false);return;}
      new Thread(()->{
        try(OutputStream out=getContentResolver().openOutputStream(intent.getData(),"wt")){
          out.write(bytes);finishCall(id,true);
        }catch(Exception e){finishCall(id,false);}
      }).start();
    }
  }
  @Override protected void onPause(){web.onPause();super.onPause();}
  @Override protected void onResume(){super.onResume();web.onResume();}
  @Override protected void onDestroy(){web.destroy();super.onDestroy();}
  @Override public void onBackPressed(){
    web.evaluateJavascript("(()=>{const all=document.querySelectorAll('dialog[open]'),d=all[all.length-1];if(d){const close=d.querySelector('#close')||d.querySelector('header button');if(close)close.click();else if(d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close();return true}const b=document.querySelector('[data-tab=today]');if(b&&!b.hasAttribute('aria-current')){b.click();return true}return false})()",v->{if(!"true".equals(v))moveTaskToBack(true);});
  }
  public class Bridge {
    @JavascriptInterface public void invoke(int id,String method,String data){
      try {
        if(method.equals("permission")){
          runOnUiThread(()->{
            if(Build.VERSION.SDK_INT>=33 && !granted(ALERT)){
              permissionId=id;requestPermissions(new String[]{ALERT},2);
            } else finishCall(id,getSystemService(NotificationManager.class).areNotificationsEnabled());
          });
        } else if(method.equals("schedule")){
          JSONArray dates=getSystemService(NotificationManager.class).areNotificationsEnabled()
              ? new JSONArray(data) : new JSONArray();
          AlarmManager alarms=getSystemService(AlarmManager.class);
          for(int i=0;i<20;i++){
            PendingIntent p=PendingIntent.getBroadcast(Diary.this,i,new Intent(Diary.this,Due.class).putExtra("id",i),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            alarms.cancel(p);
            if(i<dates.length() && dates.getLong(i)>System.currentTimeMillis())
              alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,dates.getLong(i),p);
          }
          finishCall(id,true);
        } else if(method.equals("clearExports")){
          File[] cache=getCacheDir().listFiles();
          boolean ok=cache!=null;
          if(cache!=null)for(File item:cache)
            if(item.isFile() && item.getName().matches("[0-9a-fA-F-]{36}\\.png"))ok=item.delete()&&ok;
          finishCall(id,ok);
        } else if(method.equals("backup")){
          final byte[] bytes=android.util.Base64.decode(data,0);
          runOnUiThread(()->{
            if(exportData!=null){finishCall(id,false);return;}
            exportData=bytes; exportId=id;
            try {startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
              .setType("application/json").putExtra(Intent.EXTRA_TITLE,"回声日记.json"),4);}
            catch(Exception e){exportData=null;finishCall(id,false);}
          });
        } else if(method.equals("share")){
          String file=UUID.randomUUID()+".png";
          for(File old:getCacheDir().listFiles()) if(old.getName().endsWith(".png") && old.lastModified()<System.currentTimeMillis()-3600000)old.delete();
          try(FileOutputStream out=new FileOutputStream(new File(getCacheDir(),file))){out.write(android.util.Base64.decode(data,0));}
          Uri uri=Uri.parse("content://"+getPackageName()+".card/"+file);
          Intent share=new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
          share.setClipData(ClipData.newUri(getContentResolver(),"心情卡",uri));
          startActivity(Intent.createChooser(share,"分享心情卡"));
          finishCall(id,true);
        } else finishCall(id,false);
      } catch(Exception e){finishCall(id,false);}
    }
  }
  public static class Due extends BroadcastReceiver {
    public void onReceive(Context ctx,Intent intent){
      PendingIntent tap=PendingIntent.getActivity(ctx,0,new Intent(ctx,Diary.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE);
      Notification n=new Notification.Builder(ctx,CHANNEL).setSmallIcon(ctx.getApplicationInfo().icon)
        .setContentTitle("回声日记").setContentText("有一颗胶囊到时间了").setAutoCancel(true).setContentIntent(tap).build();
      ctx.getSystemService(NotificationManager.class).notify(intent.getIntExtra("id",0),n);
    }
  }
  public static class Card extends ContentProvider {
    public boolean onCreate(){return true;}
    public String getType(Uri uri){return "image/png";}
    File image(Uri uri){
      String name=uri.getLastPathSegment();
      if(name==null||!name.matches("[a-f0-9-]{36}[.]png")) throw new SecurityException();
      return new File(getContext().getCacheDir(),name);
    }
    public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{
      return ParcelFileDescriptor.open(image(u),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    public Cursor query(Uri u,String[] p,String s,String[] a,String o){
      MatrixCursor c=new MatrixCursor(new String[]{"_display_name","_size"});
      c.addRow(new Object[]{"回声日记.png",image(u).length()});return c;
    }
    public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    public int update(Uri u,ContentValues v,String s,String[] a){return 0;}
    public int delete(Uri u,String s,String[] a){return 0;}
  }
}
