package DataModel.trafficResolvers;

import DataModel.JunctionNode;

import java.util.List;

public record PhaseData(List<JunctionNode> nodes, int time) {}
