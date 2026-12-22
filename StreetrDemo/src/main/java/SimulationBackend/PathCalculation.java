package SimulationBackend;

import DataModel.JunctionNode;
import DataModel.StreetFragment;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

public class PathCalculation {
    List<JunctionNode> G;
    double variantChance;
    Random rand;

    private double bestPathLen = Double.MAX_VALUE;
    private JunctionNode meetingNode = null;
    private final Object lock = new Object();

    public  PathCalculation(List<JunctionNode> nodes, double chance, Random random) {
        this.rand = random;
        this.G = new ArrayList<>(nodes);
        this.variantChance = chance;
    }

    public void removeNodes(List<JunctionNode> toRemove, List<JunctionNode> intersections){
        for (JunctionNode node : toRemove) {
            if (G.contains(node)) {
                for (JunctionNode neighbour : node.getOutgoingNodes()) {
                    int index = G.indexOf(neighbour);

                    if (index != -1) {
                        G.get(index).removeIngoingNode(node);
                    }
                }

                for (JunctionNode neighbour : node.getIngoingNodes()) {
                    int index = G.indexOf(neighbour);

                    if (index != -1) {
                        G.get(index).removeOutgoingNode(node);
                    }
                }
            }
        }
        G.removeAll(toRemove);
        for (JunctionNode node1: intersections) {
            for (JunctionNode node2: intersections) {
                if (node1.equals(node2)) continue;
                if (node1.getIngoingNodes().contains(node2)) {
                    node1.removeIngoingNode(node2);
                    node2.removeOutgoingNode(node1);
                }
                if (node1.getOutgoingNodes().contains(node2)) {
                    node1.removeOutgoingNode(node2);
                    node2.removeIngoingNode(node1);
                }
            }
        }
        for (JunctionNode intersection : intersections) {
            int index = G.indexOf(intersection);
            if (index != -1) {
                G.set(index, intersection);
            }
        }
    }

    private double estimateDistance(JunctionNode a, JunctionNode b) {
        double dx = a.getCoordinate().getX() - b.getCoordinate().getX();
        double dy = a.getCoordinate().getY() - b.getCoordinate().getY();
        return Math.sqrt(dx * dx + dy * dy);
        //działa dla najkrtószej trasy dla waiantu z natężeniem trzeba będzie pozmieniać
    }

    public ArrayList<JunctionNode> CalculatePath(JunctionNode start, JunctionNode end){
        if (start == null || end == null){
            return new ArrayList<>();
        }
        double chance = rand.nextDouble();
        int x = (chance > variantChance) ? 0 : 1;

        bestPathLen = Double.MAX_VALUE;
        meetingNode = null;

        Map<JunctionNode, JunctionNode> parentsF = new ConcurrentHashMap<>();
        Map<JunctionNode, JunctionNode> parentsB = new ConcurrentHashMap<>();
        Map<JunctionNode, Double> distancesF = new ConcurrentHashMap<>();
        Map<JunctionNode, Double> distancesB = new ConcurrentHashMap<>();

        class Path implements Runnable {
            JunctionNode start;
            JunctionNode end;
            Boolean direction;
            public Path(JunctionNode startNode, JunctionNode endNode, Boolean isBackward){
                start = startNode;
                end = endNode;
                direction = isBackward;
            }

            @Override
            public void run(){
                Map<JunctionNode, Double> distances = direction ? distancesF : distancesB;
                Map<JunctionNode, Double> otherDistances = direction ? distancesB : distancesF;
                Map<JunctionNode, JunctionNode> parents = direction ? parentsF : parentsB;
                Map<JunctionNode, Double> estimatedTotalDistances = new HashMap<>();

                PriorityQueue<JunctionNode> unvisited = new PriorityQueue<>(
                        Comparator.comparingDouble(n -> estimatedTotalDistances.getOrDefault(n, Double.MAX_VALUE))
                );

                for (JunctionNode n : G) {
                    distances.put(n, Double.MAX_VALUE);
                    estimatedTotalDistances.put(n, Double.MAX_VALUE);
                }

                distances.put(start, 0.0);
                estimatedTotalDistances.put(start, estimateDistance(start, end));
                unvisited.add(start);

                while (!unvisited.isEmpty()) {
                    JunctionNode current = unvisited.poll();

                    if (otherDistances.containsKey(current) && otherDistances.get(current) != Double.MAX_VALUE) {
                        double totalDist = distances.get(current) + otherDistances.get(current);
                        synchronized (lock) {
                            if (totalDist < bestPathLen) {
                                bestPathLen = totalDist;
                                meetingNode = current;
                            }
                        }
                    }

                    if (estimatedTotalDistances.get(current) >= bestPathLen) break;

                    if (current.equals(end)) break;

                    Set<JunctionNode> Nodes;
                    if (direction){
                        Nodes = current.getOutgoingNodes();
                    } else {
                        Nodes = current.getIngoingNodes();
                    }

                    for (JunctionNode neighbor : Nodes) {
                        double weight;
                        StreetFragment fragment = current.getStreetsMap().get(neighbor);
                        weight = fragment.getLength();

                        if (x == 1) {
                            if (direction){
                                weight += fragment.getCarsFromFragment(neighbor)/weight;
                            } else {
                                weight += fragment.getCarsFromFragment(current)/weight;
                            }
                        }
                        double newDist = distances.get(current) + weight;

                        if (newDist < distances.get(neighbor)) {
                            distances.put(neighbor, newDist);
                            estimatedTotalDistances.put(neighbor, newDist + estimateDistance(neighbor, end));
                            parents.put(neighbor, current);
                            unvisited.add(neighbor);
                        }
                    }
                }
            }
        }

        Thread t1 = new Thread(new Path(start, end, true));
        Thread t2 = new Thread(new Path(end, start, false));

        t1.start();
        t2.start();
        try {
            t1.join();
            t2.join();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            System.err.println("Error");
            return new ArrayList<>();
        }

        if (meetingNode == null) return new ArrayList<>();

        ArrayList<JunctionNode> path = new ArrayList<>();
        JunctionNode temp = meetingNode;

        while (temp != null) {
            path.add(temp);
            temp = parentsF.get(temp);
        }
        Collections.reverse(path);

        temp = parentsB.get(meetingNode);
        while (temp != null) {
            path.add(temp);
            temp = parentsB.get(temp);
        }

        return path;
    }
}


