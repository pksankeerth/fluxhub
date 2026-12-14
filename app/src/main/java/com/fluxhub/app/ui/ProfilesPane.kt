package com.fluxhub.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fluxhub.app.data.ProfileManager
import com.fluxhub.app.model.UserProfile
import com.fluxhub.app.ui.theme.*

@Composable
fun ProfilesPane(
    profileManager: ProfileManager,
    onProfileChanged: () -> Unit = {}
) {
    val profiles by profileManager.profiles.collectAsState()
    val activeProfile by profileManager.activeProfile.collectAsState()

    var newName by remember { mutableStateOf("") }
    var newPin by remember { mutableStateOf("") }
    var newKidsMode by remember { mutableStateOf(false) }
    var pinPromptTarget by remember { mutableStateOf<UserProfile?>(null) }
    var enteredPin by remember { mutableStateOf("") }
    var pinError by remember { mutableStateOf<String?>(null) }

    GlassSurface(modifier = Modifier.fillMaxWidth(), cornerRadius = 18.dp, elevated = true) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                text = "Multi-User Profiles (FLOX Schema · PIN Protected)",
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp
            )

            profiles.forEach { prof ->
                val isCurrent = prof.id == activeProfile.id
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (isCurrent) FluxAccentCyan.copy(alpha = 0.2f) else Color(0x14FFFFFF))
                        .clickable {
                            if (prof.hasPin && !isCurrent) {
                                enteredPin = ""
                                pinError = null
                                pinPromptTarget = prof
                            } else {
                                profileManager.switchProfile(prof.id)
                                onProfileChanged()
                            }
                        }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Rounded.AccountCircle,
                        contentDescription = null,
                        tint = Color(prof.avatarColor),
                        modifier = Modifier.size(26.dp)
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (isCurrent) "${prof.name} (Active)" else prof.name,
                            color = Color.White,
                            fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Medium,
                            fontSize = 14.sp
                        )
                        Text(
                            text = buildString {
                                append(if (prof.isKidsMode) "Kids Mode" else "Standard")
                                if (prof.hasPin) append(" · PIN Locked")
                            },
                            color = if (prof.isKidsMode) FluxReadyEmerald else Color(0xFF94A3B8),
                            fontSize = 11.sp
                        )
                    }
                    if (prof.hasPin) {
                        Icon(Icons.Rounded.Lock, contentDescription = "PIN Protected", tint = FluxWarnAmber, modifier = Modifier.size(18.dp))
                    }
                    if (prof.id != ProfileManager.DEFAULT_PROFILE_ID) {
                        IconButton(
                            onClick = {
                                profileManager.deleteProfile(prof.id)
                                onProfileChanged()
                            }
                        ) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = "Delete", tint = FluxLowCoral)
                        }
                    }
                }
            }

            HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = newName,
                    onValueChange = { newName = it },
                    label = { Text("New Profile Name", fontSize = 12.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                OutlinedTextField(
                    value = newPin,
                    onValueChange = { if (it.length <= 4) newPin = it.filter(Char::isDigit) },
                    label = { Text("4-Digit PIN (Opt)", fontSize = 12.sp) },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.width(150.dp)
                )
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = newKidsMode, onCheckedChange = { newKidsMode = it })
                Text("Kids Mode", color = Color.White, fontSize = 13.sp)
                Spacer(modifier = Modifier.weight(1f))
                Button(
                    onClick = {
                        if (newName.isNotBlank()) {
                            profileManager.createProfile(
                                name = newName,
                                isKidsMode = newKidsMode,
                                pin = newPin.takeIf { it.length == 4 }
                            )
                            newName = ""
                            newPin = ""
                            newKidsMode = false
                            onProfileChanged()
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = FluxAccentCyan)
                ) {
                    Text("+ Create Profile", color = Color.Black, fontWeight = FontWeight.Bold)
                }
            }
        }
    }

    pinPromptTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { pinPromptTarget = null },
            title = { Text("Enter 4-Digit PIN for ${target.name}", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = enteredPin,
                        onValueChange = { if (it.length <= 4) enteredPin = it.filter(Char::isDigit) },
                        label = { Text("4-Digit PIN") },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    pinError?.let { Text(it, color = FluxLowCoral, fontSize = 12.sp) }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (profileManager.switchProfile(target.id, enteredPin)) {
                            pinPromptTarget = null
                            onProfileChanged()
                        } else {
                            pinError = "Incorrect PIN."
                        }
                    }
                ) {
                    Text("Unlock")
                }
            },
            dismissButton = {
                TextButton(onClick = { pinPromptTarget = null }) { Text("Cancel") }
            }
        )
    }
}
