package tech.mnplatform.sportprogression;

import android.app.Notification;

/**
 * Lets Chrome hand the site's notifications (the rest timer) to the app, so
 * Android shows them as Iron Pulse, with its own icon and notification
 * settings, instead of under Chrome. Same setup as Bubblewrap's template.
 *
 * A web notification cannot count down by itself, so the app does it: the
 * site gives the running rest notification its end time as timestamp
 * ("when"), and a "when" in the future turns into Android's own live
 * countdown. Android ticks it, also with the app closed or the phone locked.
 */
public class DelegationService extends
        com.google.androidbrowserhelper.trusted.DelegationService {

    @Override
    public void onCreate() {
        super.onCreate();
    }

    @Override
    public boolean onNotifyNotificationWithChannel(
            String platformTag, int platformId, Notification notification, String channelName) {
        return super.onNotifyNotificationWithChannel(
                platformTag, platformId, withCountdown(notification), channelName);
    }

    /** Only the running rest has an end time in the future; "Rest over" and others stay as they are. */
    private Notification withCountdown(Notification notification) {
        if (notification.when <= System.currentTimeMillis() + 1000) return notification;
        try {
            return Notification.Builder.recoverBuilder(this, notification)
                    .setWhen(notification.when)
                    .setShowWhen(true)
                    .setUsesChronometer(true)
                    .setChronometerCountDown(true)
                    .build();
        } catch (RuntimeException e) {
            // Could not rebuild it: show the notification with the end time instead.
            return notification;
        }
    }
}
