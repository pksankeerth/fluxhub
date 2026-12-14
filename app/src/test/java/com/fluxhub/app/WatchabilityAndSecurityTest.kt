package com.fluxhub.app

import com.fluxhub.app.data.ConnectorRepository
import com.fluxhub.app.model.QualityTier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchabilityAndSecurityTest {

    @Test
    fun qualityClassifierCategorizesRemuxAndCamProperly() {
        assertEquals(QualityTier.BLURAY_REMUX, QualityTier.classify("Dune.2024.2160p.BluRay.REMUX.TrueHD"))
        assertEquals(QualityTier.HD_1080P, QualityTier.classify("Movie.2025.1080p.WEB-DL"))
        assertEquals(QualityTier.LOW_QUALITY_CAM, QualityTier.classify("NewMovie.2026.HDTS.CAM"))
    }

    @Test
    fun repositoryEnforcesHttpsOnly() {
        val repo = ConnectorRepository()
        assertFalse(repo.validateHttpsUrl("http://insecure.server.local").isSuccess)
        assertTrue(repo.validateHttpsUrl("https://secure.server.example.com").isSuccess)
    }
}
