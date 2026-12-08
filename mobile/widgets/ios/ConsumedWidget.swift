import WidgetKit
import SwiftUI

// MARK: - Shared snapshot model (matches mobile/widgetSnapshot.ts)

struct ConsumedWidgetItem: Codable, Identifiable {
    let id: String
    let title: String
    let creator: String?
    let type: String
    let icon: String
    let dateFinished: String
}

struct ConsumedWidgetSnapshot: Codable {
    let version: Int
    let updatedAt: String
    let monthLabel: String
    let monthCount: Int
    let yearCount: Int
    let inProgress: [ConsumedWidgetItem]
    let latestFinished: ConsumedWidgetItem?
    let summary: String

    static let placeholder = ConsumedWidgetSnapshot(
        version: 1,
        updatedAt: "",
        monthLabel: "This month",
        monthCount: 4,
        yearCount: 18,
        inProgress: [
            ConsumedWidgetItem(
                id: "00000000-0000-0000-0000-000000000000",
                title: "Dune",
                creator: "Frank Herbert",
                type: "book",
                icon: "📖",
                dateFinished: "2026-12-01"
            )
        ],
        latestFinished: nil,
        summary: "This month: 4 items"
    )
}

// MARK: - Timeline provider

private let appGroupId = "group.com.consumed.app"
private let snapshotKey = "consumed.widget.snapshot"

struct ConsumedEntry: TimelineEntry {
    let date: Date
    let snapshot: ConsumedWidgetSnapshot
}

struct ConsumedProvider: TimelineProvider {
    func placeholder(in context: Context) -> ConsumedEntry {
        ConsumedEntry(date: Date(), snapshot: .placeholder)
    }

    func getSnapshot(in context: Context, completion: @escaping (ConsumedEntry) -> Void) {
        completion(ConsumedEntry(date: Date(), snapshot: loadSnapshot() ?? .placeholder))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ConsumedEntry>) -> Void) {
        let entry = ConsumedEntry(date: Date(), snapshot: loadSnapshot() ?? .placeholder)
        let nextRefresh = Calendar.current.date(byAdding: .hour, value: 2, to: Date()) ?? Date()
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }

    private func loadSnapshot() -> ConsumedWidgetSnapshot? {
        guard let defaults = UserDefaults(suiteName: appGroupId),
              let raw = defaults.string(forKey: snapshotKey),
              let data = raw.data(using: .utf8) else {
            return nil
        }
        return try? JSONDecoder().decode(ConsumedWidgetSnapshot.self, from: data)
    }
}

// MARK: - Widget view

private extension Color {
    static let paperBg = Color(red: 0.965, green: 0.945, blue: 0.906)      // #F6F1E7
    static let inkPrimary = Color(red: 0.169, green: 0.149, blue: 0.125)   // #2B2620
    static let inkMuted = Color(red: 0.420, green: 0.380, blue: 0.325)     // #6B6153
    static let terracotta = Color(red: 0.541, green: 0.294, blue: 0.149)   // #8A4B26
}

struct ConsumedWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ConsumedEntry

    var body: some View {
        let s = entry.snapshot
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("consumed")
                    .font(.caption.weight(.bold))
                    .foregroundColor(.terracotta)
                Spacer()
                Text(s.summary)
                    .font(.caption2.weight(.semibold))
                    .foregroundColor(.inkMuted)
                    .lineLimit(1)
            }

            if let first = s.inProgress.first {
                Text("On the go")
                    .font(.caption2)
                    .foregroundColor(.inkMuted)
                if family == .systemSmall {
                    itemRow(first)
                } else {
                    ForEach(s.inProgress.prefix(3)) { item in
                        itemRow(item)
                    }
                }
            } else if let latest = s.latestFinished {
                Text("Last finished")
                    .font(.caption2)
                    .foregroundColor(.inkMuted)
                itemRow(latest)
            } else {
                Text("Quiet shelf so far")
                    .font(.subheadline)
                    .foregroundColor(.inkMuted)
            }

            Spacer(minLength: 0)

            HStack {
                Text("\(s.yearCount) this year")
                    .font(.caption2)
                    .foregroundColor(.inkMuted)
                Spacer()
                Link(destination: URL(string: "consumed://add")!) {
                    Text("+ Add")
                        .font(.caption.weight(.bold))
                        .foregroundColor(.terracotta)
                }
            }
        }
        .padding(14)
        .containerBackground(Color.paperBg, for: .widget)
    }

    @ViewBuilder
    private func itemRow(_ item: ConsumedWidgetItem) -> some View {
        HStack(spacing: 6) {
            Text(item.icon)
                .font(.subheadline)
            VStack(alignment: .leading, spacing: 1) {
                Text(item.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundColor(.inkPrimary)
                    .lineLimit(1)
                if let creator = item.creator, !creator.isEmpty {
                    Text(creator)
                        .font(.caption2)
                        .foregroundColor(.inkMuted)
                        .lineLimit(1)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

@main
struct ConsumedWidget: Widget {
    let kind = "ConsumedWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: ConsumedProvider()) { entry in
            ConsumedWidgetView(entry: entry)
        }
        .configurationDisplayName("consumed")
        .description("See what you're reading or watching and this month's count.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
