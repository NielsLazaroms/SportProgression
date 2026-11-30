package tech.mnplatform.sportprogression;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import android.view.View;
import android.widget.RemoteViews;

/**
 * Ends the rest countdown on time. Android's countdown keeps going below zero,
 * and the site's own "Rest over" notification can come late while Chrome is
 * in the background, so an alarm at the end time turns the countdown into
 * "Rest over, next set!" itself. The site's notification replaces it when it
 * arrives, with the same text.
 */
public class RestOverReceiver extends BroadcastReceiver {

    private static final String EXTRA_TAG = "tag";
    private static final String EXTRA_ID = "id";

    /** Sets the alarm for this notification; a newer rest (+30 s, a new set) replaces it. */
    static void schedule(Context context, String tag, int id, long when) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        Intent intent = new Intent(context, RestOverReceiver.class)
                .putExtra(EXTRA_TAG, tag)
                .putExtra(EXTRA_ID, id);
        PendingIntent pending = PendingIntent.getBroadcast(context, (tag + id).hashCode(), intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending);
            } else {
                alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending);
            }
        } catch (SecurityException e) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pending);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String tag = intent.getStringExtra(EXTRA_TAG);
        int id = intent.getIntExtra(EXTRA_ID, 0);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        for (StatusBarNotification active : manager.getActiveNotifications()) {
            if (active.getId() != id || !java.util.Objects.equals(active.getTag(), tag)) continue;
            Notification running = active.getNotification();
            // Gone, already "Rest over", or the rest was made longer: leave it.
            if (running.when > System.currentTimeMillis() + 1000) return;
            if (running.contentView == null) return;
            RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.notification_rest);
            view.setViewVisibility(R.id.rest_countdown, View.GONE);
            view.setViewVisibility(R.id.rest_done, View.VISIBLE);
            try {
                Notification done = Notification.Builder.recoverBuilder(context, running)
                        .setCustomContentView(view)
                        .setCustomBigContentView(view)
                        .setWhen(System.currentTimeMillis())
                        // Stop the header countdown; it would count up from zero.
                        .setUsesChronometer(false)
                        .setChronometerCountDown(false)
                        .setShowWhen(false)
                        .setSmallIcon(R.drawable.ic_notification_icon)
                        .setLargeIcon((android.graphics.drawable.Icon) null)
                        .build();
                manager.notify(tag, id, done);
            } catch (RuntimeException e) {
                // Could not rebuild it: the site's own "Rest over" follows.
            }
            return;
        }
    }
}
