package com.savelater.android

import android.app.Application
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import com.savelater.android.data.CaptureRepository

class SaveLaterApp : Application() {
    lateinit var repository: CaptureRepository
        private set

    override fun onCreate() {
        super.onCreate()
        repository = CaptureRepository(this)
        repository.recoverPendingOnStartup()
        registerConnectivityRetryCallback()
    }

    private fun registerConnectivityRetryCallback() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()

        runCatching {
            cm.registerNetworkCallback(
                request,
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) {
                        repository.retryPendingOnConnectivityRestored()
                    }
                }
            )
        }
    }
}
