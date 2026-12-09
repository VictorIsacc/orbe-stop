package com.orbe.stop;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;

import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.Enumeration;

final class WifiAddress {
    static String find(Context context) {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        if (manager != null) {
            String active = onWifi(manager, manager.getActiveNetwork());
            if (active != null) return active;
            for (Network network : manager.getAllNetworks()) {
                String address = onWifi(manager, network);
                if (address != null) return address;
            }
        }
        // A phone sharing its own access point may not expose it as a connected Wi-Fi network.
        return hotspot();
    }

    private static String onWifi(ConnectivityManager manager, Network network) {
        if (network == null) return null;
        NetworkCapabilities capabilities = manager.getNetworkCapabilities(network);
        if (capabilities == null || !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return null;
        LinkProperties properties = manager.getLinkProperties(network);
        if (properties != null) {
            for (LinkAddress address : properties.getLinkAddresses()) {
                String ip = address.getAddress().getHostAddress();
                if (LocalServer.privateIp(ip) && !LocalServer.LOOPBACK.equals(ip)) return ip;
            }
        }
        return null;
    }

    private static String hotspot() {
        String wifi = null;
        try {
            Enumeration<NetworkInterface> adapters = NetworkInterface.getNetworkInterfaces();
            if (adapters == null) return null;
            while (adapters.hasMoreElements()) {
                NetworkInterface adapter = adapters.nextElement();
                if (!adapter.isUp()) continue;
                String name = adapter.getName();
                boolean accessPoint = name.matches("(?:softap|ap|swlan)[0-9]+");
                if (!accessPoint && !name.matches("wlan[0-9]+")) continue;
                Enumeration<InetAddress> addresses = adapter.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    String ip = addresses.nextElement().getHostAddress();
                    if (!LocalServer.privateIp(ip) || LocalServer.LOOPBACK.equals(ip)) continue;
                    if (accessPoint) return ip;
                    if (wifi == null) wifi = ip;
                }
            }
        } catch (SocketException ignored) {
            return wifi;
        }
        return wifi;
    }
}
