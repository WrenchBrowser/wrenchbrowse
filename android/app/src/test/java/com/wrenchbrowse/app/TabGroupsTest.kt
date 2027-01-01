package com.wrenchbrowse.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TabGroupsTest {
    @Test
    fun jsonRoundTripKeepsValidGroupsAndDropsBadOnes() {
        val groups = listOf(
            TabGroup(1L, "Work", "#3b82f6"),
            TabGroup(2L, "Shopping", "#10b981"),
        )
        val json = TabGroups.serialize(groups)
        assertEquals(groups, TabGroups.parse(json))
        assertTrue(TabGroups.parse(null).isEmpty())
        assertTrue(TabGroups.parse("   ").isEmpty())
        assertTrue(TabGroups.parse("{not json").isEmpty())
        assertTrue(TabGroups.parse("{\"a\":1}").isEmpty())
        val mixed = """[{"id":1,"name":"Work","color":"#3B82F6"},{"id":1,"name":"Dup","color":"#000000"},{"id":-2,"name":"Neg","color":"#000000"},{"id":3,"name":"","color":"#000000"},{"id":4,"name":"Bad color","color":"red"},{"id":5,"name":"Ok","color":"orange"}]"""
        val parsed = TabGroups.parse(mixed)
        assertEquals(listOf("Work", "Bad color", "Ok"), parsed.map { it.name })
        assertEquals("#3b82f6", parsed[0].color)
        assertEquals("#8b5cf6", parsed[1].color)
        assertEquals("#8b5cf6", parsed[2].color)
    }

    @Test
    fun addRenameRemoveAndLimits() {
        val first = TabGroups.COLORS.size
        var groups: List<TabGroup> = emptyList()
        for (i in 0 until TabGroups.MAX_GROUPS) {
            groups = TabGroups.add(groups, (i + 1).toLong(), "Group $i", TabGroups.COLORS[i % first])!!
        }
        assertEquals(TabGroups.MAX_GROUPS, groups.size)
        assertNull(TabGroups.add(groups, 99L, "Too many", "#3b82f6"))
        assertNull(TabGroups.add(emptyList(), 1L, "   ", "#3b82f6"))
        assertNull(TabGroups.add(emptyList(), 0L, "Bad id", "#3b82f6"))
        assertEquals(1, TabGroups.add(emptyList(), 5L, "  Mine  ", "not-a-color")!!.size)
        assertEquals("Mine", TabGroups.add(emptyList(), 5L, "  Mine  ", "not-a-color")!![0].name)
        assertEquals("#8b5cf6", TabGroups.add(emptyList(), 5L, "Mine", "not-a-color")!![0].color)
        assertEquals("Work", TabGroups.rename(groups, 1L, "  Work  ").first().name)
        assertEquals("Group 1", TabGroups.rename(groups, 2L, "   ").first { it.id == 2L }.name)
        assertFalse(TabGroups.remove(groups, 1L).any { it.id == 1L })
        assertEquals(groups.size - 1, TabGroups.remove(groups, 1L).size)
        assertNotNull(TabGroups.find(groups, 2L))
        assertNull(TabGroups.find(groups, 999L))
        assertNull(TabGroups.find(groups, null))
        val longName = TabGroups.normalizeName("  " + "x".repeat(60) + "\n\u0000  ")
        assertEquals(40, longName.length)
        assertEquals("plain", TabGroups.normalizeName("pl\u0001ain\u007f"))
    }

    @Test
    fun serializeCapsAtMaximumGroups() {
        val many = (1..20).map { TabGroup(it.toLong(), "G$it", "#3b82f6") }
        assertEquals(TabGroups.MAX_GROUPS, TabGroups.parse(TabGroups.serialize(many)).size)
    }
}
