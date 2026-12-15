package com.fluxhub.app.data.providers

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.supervisorScope
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Concurrently executes enabled built-in servers, Debrid resolvers, Stremio addons,
 * and sandboxed .cs3 ProviderEngines inside supervisorScope with per-provider
 * bounded timeouts (4.5s for scrapers/addons, 6.0s for Debrid/servers).
 */
class UnifiedSourceAggregator {

    data class AggregationResult(
        val candidates: List<StreamCandidate>,
        val timedOutOrFailedProviders: List<String>
    )

    suspend fun aggregate(
        query: MediaQuery,
        providers: List<ProviderEngine>
    ): AggregationResult = supervisorScope {
        val enabledProviders = providers.filter { it.isEnabled }
        val failedOrTimedOut = mutableListOf<String>()

        val deferred = enabledProviders.map { provider ->
            async {
                val timeoutMs = provider.kind.timeoutMs
                val result = try {
                    withTimeoutOrNull(timeoutMs) {
                        provider.searchStreams(query)
                    }
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Throwable) {
                    null
                }

                if (result == null) {
                    synchronized(failedOrTimedOut) {
                        failedOrTimedOut.add(provider.name)
                    }
                    emptyList()
                } else {
                    result
                }
            }
        }

        val allCandidates = deferred.awaitAll()
            .flatten()
            .distinctBy { it.url.trim() }
            .sortedWith(
                compareByDescending<StreamCandidate> { it.qualityTier.isRecommended }
                    .thenByDescending { BestStreamSelector.scoreStream(it) }
                    .thenBy { if (it.latencyMs > 0L) it.latencyMs else Long.MAX_VALUE }
                    .thenBy { it.qualityTier.ordinal }
            )

        AggregationResult(
            candidates = allCandidates,
            timedOutOrFailedProviders = failedOrTimedOut.toList()
        )
    }

    companion object {
        fun statusMessage(candidates: List<StreamCandidate>, enabledProviderCount: Int): String {
            return if (candidates.isEmpty()) {
                "No streams indexed yet for this title"
            } else {
                "Found ${candidates.size} stream(s) across $enabledProviderCount enabled source(s)."
            }
        }
    }
}
