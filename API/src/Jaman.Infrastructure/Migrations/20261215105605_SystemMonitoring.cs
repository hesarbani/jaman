using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Jaman.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class SystemMonitoring : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MonitoringIncidents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    OpenedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ResolvedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    AcknowledgedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ActorId = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MonitoringIncidents", x => x.Id);
                    table.CheckConstraint("CK_Monitoring_State", "[Revision]>0 AND ([ResolvedUtc] IS NULL OR [ResolvedUtc]>=[OpenedUtc]) AND (([AcknowledgedUtc] IS NULL AND [ActorId] IS NULL AND [Note] IS NULL) OR ([AcknowledgedUtc] IS NOT NULL AND [AcknowledgedUtc]>=[OpenedUtc] AND [ActorId] IS NOT NULL AND [Note] IS NOT NULL))");
                    table.ForeignKey(
                        name: "FK_MonitoringIncidents_Users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringIncidents_ActorId",
                table: "MonitoringIncidents",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringIncidents_Code",
                table: "MonitoringIncidents",
                column: "Code",
                unique: true,
                filter: "[ResolvedUtc] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_MonitoringIncidents_ResolvedUtc",
                table: "MonitoringIncidents",
                column: "ResolvedUtc");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MonitoringIncidents");
        }
    }
}
